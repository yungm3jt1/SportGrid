/**
 * [v0.3] Konfiguracja obiektów przez operatora — nowy obiekt sportowy bez zmian w kodzie.
 * Kolejność: szkoła → obiekt + strefy → zasoby (tryb, slot, pojemność, cena, sporty) → godziny (okna MOSiR)
 * → urządzenia → PATCH status=ACTIVE. Wszystko tylko dla roli OPERATOR, z audytem w Event.
 *
 * Reużywa istniejącego modelu (Facility/Zone/Resource/ScheduleBlock OPERATOR/Device) — dostępność,
 * hold, bilety i otwieranie działają dla nowego obiektu tą samą ścieżką co dla obiektów z seeda.
 * Nadzór (ratownik/instruktor): facility.requiresStaff — okna godzin są oknami dyżuru personelu.
 */
import type { Prisma, User } from "@prisma/client";
import type * as C from "@/lib/contracts/domain";
import type { OutputInput, UpdateDeviceInput } from "@/lib/contracts/control";
import { ESP32_PRESET } from "@/lib/contracts/control";
import type { DeviceProvisionResponse, OpeningHoursResponse } from "@/lib/contracts/api";
import { prisma } from "../db";
import { AppError, err } from "../errors";
import { newToken, sha256Hex } from "../crypto";
import { addDays, warsawToUtc, weekday } from "../time";
import { toDevice, toFacility, toResource, toSchool } from "../mappers";
import { VISIBLE_PHOTOS_INCLUDE } from "../domain/photos";
import { logEvent } from "./events";
import { outputCreateData, outputsForRegistration, toControlOutputs, validateOutputSet } from "./control";

const PL: Record<string, string> = { ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z" };
export function slugify(s: string, max = 40): string {
  return s
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (c) => PL[c] ?? c)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
}

function requireOperator(user: User) {
  if (user.role !== "OPERATOR") throw err.forbidden("Konfiguracja obiektów wymaga roli operatora");
}

async function ensureFree(kind: string, exists: Promise<unknown | null>, id: string) {
  if (await exists) throw new AppError("INVALID_STATE", `${kind} o ID „${id}” już istnieje`, { id });
}

async function loadFacility(id: string) {
  const f = await prisma.facility.findUnique({ where: { id }, include: { resources: true, zones: true, photos: VISIBLE_PHOTOS_INCLUDE } });
  if (!f) throw err.notFound("Obiekt");
  return f;
}

export async function createSchool(user: User, input: { id?: string; name: string; shortName: string; district: string; addressLabel: string; rules: C.SchoolRules }, at: Date): Promise<C.School> {
  requireOperator(user);
  const id = input.id ?? `school-${slugify(input.shortName, 30)}`;
  await ensureFree("Szkoła", prisma.school.findUnique({ where: { id } }), id);
  const s = await prisma.school.create({
    data: { id, name: input.name, shortName: input.shortName, district: input.district, addressLabel: input.addressLabel, rules: input.rules as unknown as Prisma.InputJsonValue },
  });
  void at;
  return toSchool(s);
}

export async function createFacility(
  user: User,
  input: {
    id?: string;
    schoolId: string;
    name: string;
    kind: C.FacilityKind;
    addressLabel: string;
    coordinates?: { lat: number; lng: number } | null;
    rules: { maxPeople: number; requiresStaff: boolean; bufferMinutes: number; bookingMode: C.BookingMode };
    accessibility: Record<string, boolean | string>;
    zones: { id?: string; name: string }[];
    status: C.FacilityStatus;
  },
  at: Date,
): Promise<C.Facility> {
  requireOperator(user);
  const school = await prisma.school.findUnique({ where: { id: input.schoolId } });
  if (!school) throw err.notFound("Szkoła");
  const id = input.id ?? slugify(input.name);
  if (id.length < 3) throw err.validation("Nie można utworzyć ID z nazwy — podaj id");
  await ensureFree("Obiekt", prisma.facility.findUnique({ where: { id } }), id);
  const zones = zoneRows(id, input.zones);

  await prisma.$transaction(async (tx) => {
    await tx.facility.create({
      data: {
        id,
        schoolId: school.id,
        name: input.name,
        kind: input.kind,
        status: input.status,
        statusReason: input.status === "DISABLED" ? "Konfiguracja w toku" : null,
        addressLabel: input.addressLabel,
        lat: input.coordinates?.lat ?? null,
        lng: input.coordinates?.lng ?? null,
        maxPeople: input.rules.maxPeople,
        requiresStaff: input.rules.requiresStaff,
        bufferMinutes: input.rules.bufferMinutes,
        bookingMode: input.rules.bookingMode,
        accessibility: input.accessibility as Prisma.InputJsonValue,
        createdAt: at,
      },
    });
    await tx.zone.createMany({ data: zones.map((z) => ({ ...z, facilityId: id })) });
    await logEvent(tx, { facilityId: id, type: "FACILITY_CREATED", timestamp: at, actorId: user.id, message: `Utworzono obiekt „${input.name}” (konfiguracja operatora)`, metadata: { kind: input.kind, zones: zones.map((z) => z.id) } });
  });
  return toFacility(await loadFacility(id));
}

function zoneRows(facilityId: string, zones: { id?: string; name: string }[]) {
  const rows = zones.map((z) => ({ id: z.id ?? `${facilityId}-z-${slugify(z.name, 20)}`, name: z.name }));
  const dup = rows.find((r, i) => rows.findIndex((x) => x.id === r.id) !== i);
  if (dup) throw err.validation(`Zduplikowane ID strefy: ${dup.id}`);
  return rows;
}

export async function addZones(user: User, facilityId: string, zones: { id?: string; name: string }[], at: Date): Promise<C.Facility> {
  requireOperator(user);
  await loadFacility(facilityId);
  const rows = zoneRows(facilityId, zones);
  const taken = await prisma.zone.findMany({ where: { id: { in: rows.map((r) => r.id) } }, select: { id: true } });
  if (taken.length) throw new AppError("INVALID_STATE", "Strefa o tym ID już istnieje", { ids: taken.map((t) => t.id) });
  await prisma.zone.createMany({ data: rows.map((z) => ({ ...z, facilityId })) });
  await logEvent(prisma, { facilityId, type: "FACILITY_ZONES_ADDED", timestamp: at, actorId: user.id, message: `Dodano strefy: ${rows.map((r) => r.name).join(", ")}`, metadata: { zones: rows.map((r) => r.id) } });
  return toFacility(await loadFacility(facilityId));
}

export async function updateFacility(
  user: User,
  facilityId: string,
  input: { name?: string; status?: C.FacilityStatus; statusReason?: string | null; rules?: Partial<{ maxPeople: number; requiresStaff: boolean; bufferMinutes: number; bookingMode: C.BookingMode }> },
  at: Date,
): Promise<C.Facility> {
  requireOperator(user);
  const f = await loadFacility(facilityId);
  if (input.status === "ACTIVE") {
    // aktywacja tylko kompletnego obiektu — inaczej mieszkańcy zobaczyliby obiekt bez terminów
    if (f.resources.length === 0) throw new AppError("INVALID_STATE", "Nie można aktywować obiektu bez zasobów");
    const windows = await prisma.scheduleBlock.count({ where: { resource: { facilityId }, type: "OPERATOR" } });
    if (windows === 0) throw new AppError("INVALID_STATE", "Nie można aktywować obiektu bez godzin udostępnienia");
  }
  if (input.rules?.maxPeople !== undefined && f.resources.some((r) => r.capacity > input.rules!.maxPeople!)) {
    throw err.validation("maxPeople mniejsze niż pojemność istniejącego zasobu");
  }
  await prisma.facility.update({
    where: { id: facilityId },
    data: {
      ...(input.name ? { name: input.name } : {}),
      ...(input.status ? { status: input.status, statusReason: input.statusReason ?? null } : input.statusReason !== undefined ? { statusReason: input.statusReason } : {}),
      ...(input.rules ?? {}),
    },
  });
  await logEvent(prisma, { facilityId, type: "FACILITY_UPDATED", severity: input.status && input.status !== "ACTIVE" ? "WARNING" : "INFO", timestamp: at, actorId: user.id, message: `Zmieniono konfigurację obiektu${input.status ? ` (status: ${input.status})` : ""}`, metadata: { changes: input as Record<string, unknown> } });
  return toFacility(await loadFacility(facilityId));
}

export async function createResource(
  user: User,
  facilityId: string,
  input: { id?: string; name: string; mode: C.ResourceMode; capacity: number; priceGrossGrosze: number; durationMinutes: number; requiredZoneIds: string[]; sports: string[] },
  at: Date,
): Promise<C.Resource> {
  requireOperator(user);
  const f = await loadFacility(facilityId);
  const zoneIds = new Set(f.zones.map((z) => z.id));
  const foreign = input.requiredZoneIds.filter((z) => !zoneIds.has(z));
  if (foreign.length) throw err.validation(`Strefy spoza obiektu: ${foreign.join(", ")}`);
  if (input.capacity > f.maxPeople) throw err.validation(`Pojemność zasobu (${input.capacity}) przekracza limit obiektu (${f.maxPeople})`);
  const id = input.id ?? `${facilityId}-${slugify(input.name, 20)}`;
  await ensureFree("Zasób", prisma.resource.findUnique({ where: { id } }), id);
  const r = await prisma.resource.create({
    data: {
      id,
      facilityId,
      name: input.name,
      mode: input.mode,
      capacity: input.capacity,
      priceGrossGrosze: input.priceGrossGrosze,
      durationMinutes: input.durationMinutes,
      requiredZoneIds: input.requiredZoneIds,
      sports: [...new Set(input.sports)],
      createdAt: at,
    },
  });
  await logEvent(prisma, { facilityId, type: "RESOURCE_CREATED", timestamp: at, actorId: user.id, message: `Dodano zasób „${input.name}” (${input.mode}, slot ${input.durationMinutes} min, ${input.capacity} os.)`, metadata: { resourceId: id } });
  return toResource(r);
}

const MAX_OPENING_DAYS = 92;

/** Materializuje tygodniowe godziny udostępnienia jako okna OPERATOR (czas lokalny Europe/Warsaw, DST obsłużony). */
export async function setOpeningHours(
  user: User,
  facilityId: string,
  input: { resourceIds?: string[]; from: string; to: string; weekly: { weekdays: number[]; from: string; to: string }[]; reason: string },
  at: Date,
): Promise<OpeningHoursResponse> {
  requireOperator(user);
  const f = await loadFacility(facilityId);
  const all = new Set(f.resources.map((r) => r.id));
  const resourceIds = input.resourceIds ?? [...all];
  if (!resourceIds.length) throw new AppError("INVALID_STATE", "Obiekt nie ma zasobów — najpierw dodaj zasób");
  const foreign = resourceIds.filter((id) => !all.has(id));
  if (foreign.length) throw err.validation(`Zasoby spoza obiektu: ${foreign.join(", ")}`);
  if (input.to < input.from) throw err.validation("'to' przed 'from'");
  const days = Math.round((Date.parse(input.to) - Date.parse(input.from)) / 86_400_000) + 1;
  if (days > MAX_OPENING_DAYS) throw err.validation(`Maksymalnie ${MAX_OPENING_DAYS} dni na jedno wywołanie`);
  for (const w of input.weekly) if (w.to <= w.from) throw err.validation(`Okno ${w.from}–${w.to}: koniec musi być po początku`);

  const res = await materializeWindows(prisma, { resourceIds, from: input.from, days, weekly: input.weekly, type: "OPERATOR", reason: input.reason, createdById: user.id, at, onOverlap: "throw" });
  await logEvent(prisma, { facilityId, type: "OPENING_HOURS_SET", timestamp: at, actorId: user.id, message: `Ustawiono godziny udostępnienia ${input.from} – ${input.to} (${res.created} okien)`, metadata: { resourceIds, created: res.created } });
  return { created: res.created, skippedExisting: res.skippedExisting, resourceIds };
}

type WindowSpec = { resourceId: string; startAt: Date; endAt: Date };

/**
 * [v0.5] Wspólny rdzeń setOpeningHours i importu prawdziwych obiektów (scripts/import-real-facilities.ts):
 * rozwija tygodniowe okna na dni (czas lokalny Europe/Warsaw) i wstawia tylko te, których nie ma
 * w identycznej postaci (resourceId, start, koniec, typ). Bez sprawdzania roli — robi to wywołujący.
 * onOverlap: "throw" = SCHEDULE_CONFLICT (API operatora), "skip" = pomiń kolidujące (import jest idempotentny
 * i nie może nadpisywać ręcznych zmian operatora).
 */
export async function materializeWindows(
  db: Prisma.TransactionClient | typeof prisma,
  opts: {
    resourceIds: string[];
    from: string;
    days: number;
    weekly: { weekdays: number[]; from: string; to: string }[];
    type: "OPERATOR" | "SCHOOL";
    reason: string;
    createdById: string | null;
    at: Date;
    onOverlap: "throw" | "skip";
  },
): Promise<{ created: number; skippedExisting: number; skippedOverlap: number }> {
  const wanted: WindowSpec[] = [];
  for (let i = 0; i < opts.days; i++) {
    const date = addDays(opts.from, i);
    const wd = weekday(date) === 0 ? 7 : weekday(date);
    for (const w of opts.weekly) {
      if (!w.weekdays.includes(wd)) continue;
      for (const resourceId of opts.resourceIds) wanted.push({ resourceId, startAt: warsawToUtc(date, w.from), endAt: warsawToUtc(date, w.to) });
    }
  }
  // spójność: okna jednego zasobu nie mogą się nakładać (siatka slotów liczona od początku okna)
  for (const a of wanted) {
    const clash = wanted.find((b) => b !== a && b.resourceId === a.resourceId && a.startAt < b.endAt && b.startAt < a.endAt);
    if (clash) throw err.validation(`Nakładające się okna w konfiguracji (${a.startAt.toISOString()})`);
  }
  const lastDay = addDays(opts.from, opts.days - 1);
  const existing = await db.scheduleBlock.findMany({
    where: { resourceId: { in: opts.resourceIds }, type: opts.type, startAt: { lt: warsawToUtc(addDays(lastDay, 1), "00:00") }, endAt: { gt: warsawToUtc(opts.from, "00:00") } },
  });
  const same = (a: WindowSpec, b: WindowSpec) => a.resourceId === b.resourceId && a.startAt.getTime() === b.startAt.getTime() && a.endAt.getTime() === b.endAt.getTime();
  const fresh = wanted.filter((w) => !existing.some((e) => same(e, w)));
  const overlaps = (w: WindowSpec) => existing.some((e) => e.resourceId === w.resourceId && w.startAt < e.endAt && e.startAt < w.endAt);
  const overlapping = fresh.filter(overlaps);
  if (overlapping.length && opts.onOverlap === "throw") {
    throw new AppError("SCHEDULE_CONFLICT", "Nowe okna nakładają się na istniejące okna MOSiR — usuń lub zmień istniejące", { count: overlapping.length });
  }
  const toCreate = fresh.filter((w) => !overlaps(w));
  if (toCreate.length) {
    await db.scheduleBlock.createMany({
      data: toCreate.map((w) => ({ ...w, type: opts.type, reason: opts.reason, createdById: opts.createdById, createdAt: opts.at })),
    });
  }
  return { created: toCreate.length, skippedExisting: wanted.length - fresh.length, skippedOverlap: overlapping.length };
}

const UNLOCK_KINDS = new Set(["LOCK", "GATE", "TURNSTILE"]);

export async function createDevice(
  user: User,
  facilityId: string,
  input: {
    id?: string;
    zoneId: string;
    name: string;
    kind: C.DeviceKind;
    adapter: "VIRTUAL" | "HTTP_POLL";
    capabilities: string[];
    /** [v0.4] wyjścia ESP32 (GPIO) */
    outputs?: OutputInput[];
    preset?: typeof ESP32_PRESET;
  },
  at: Date,
): Promise<DeviceProvisionResponse> {
  requireOperator(user);
  const f = await loadFacility(facilityId);
  if (!f.zones.some((z) => z.id === input.zoneId)) throw err.validation("Strefa nie należy do obiektu");
  // [v0.4] wyjścia walidujemy PRZED utworzeniem urządzenia — brak połowicznej rejestracji
  const outputs = outputsForRegistration(input);
  if (outputs.length) {
    if (input.adapter !== "HTTP_POLL") throw err.validation("Wyjścia GPIO tylko dla urządzeń HTTP_POLL (ESP32)", { reason: "NOT_HTTP_POLL" });
    validateOutputSet(outputs.map((o) => ({ key: o.key, gpio: o.gpio, sensorGpio: o.sensorGpio ?? null })));
  }
  if (input.capabilities.includes("UNLOCK") && !UNLOCK_KINDS.has(input.kind)) throw err.validation("UNLOCK tylko dla LOCK/GATE/TURNSTILE");
  if (input.capabilities.includes("COUNT") && input.kind !== "SENSOR") throw err.validation("COUNT tylko dla SENSOR");
  const id = input.id ?? `dev-${facilityId}-${slugify(input.name, 20)}`.slice(0, 60);
  await ensureFree("Urządzenie", prisma.device.findUnique({ where: { id } }), id);
  const token = input.adapter === "HTTP_POLL" ? newToken() : undefined;
  const d = await prisma.$transaction(async (tx) => {
    const created = await tx.device.create({
      data: {
        id,
        facilityId,
        zoneId: input.zoneId,
        name: input.name,
        kind: input.kind,
        adapter: input.adapter,
        tokenHash: token ? sha256Hex(token) : null,
        lastSeenAt: input.adapter === "VIRTUAL" ? at : null,
        doorState: input.capabilities.includes("DOOR_SENSOR") ? "CLOSED" : "UNKNOWN",
        capabilities: [...new Set(input.capabilities)],
        firmwareVersion: input.adapter === "VIRTUAL" ? "virtual-1.0" : null,
      },
    });
    if (outputs.length) await tx.deviceOutput.createMany({ data: outputs.map((o) => ({ deviceId: id, ...outputCreateData(o) })) });
    return created;
  });
  await logEvent(prisma, {
    facilityId,
    deviceId: id,
    type: "DEVICE_PROVISIONED",
    timestamp: at,
    actorId: user.id,
    message: `Dodano urządzenie „${input.name}” (${input.kind}, ${input.adapter})${outputs.length ? ` — wyjścia: ${outputs.map((o) => `${o.key}@GPIO${o.gpio}`).join(", ")}` : ""}`,
    metadata: { zoneId: input.zoneId, adapter: input.adapter, outputs: outputs.map((o) => ({ key: o.key, kind: o.kind, gpio: o.gpio })) },
  });
  const ctlOutputs = outputs.length ? await toControlOutputs(await prisma.deviceOutput.findMany({ where: { deviceId: id } })) : undefined;
  // token tylko w tej odpowiedzi — nie jest logowany ani zapisywany jawnie
  return {
    device: { ...toDevice(d, at), ...(ctlOutputs ? { outputs: ctlOutputs } : {}) },
    ...(token ? { deviceToken: token } : {}),
    ...(ctlOutputs ? { outputs: ctlOutputs } : {}),
  };
}

export async function rotateDeviceToken(user: User, deviceId: string, at: Date): Promise<DeviceProvisionResponse> {
  requireOperator(user);
  const d = await prisma.device.findUnique({ where: { id: deviceId } });
  if (!d) throw err.notFound("Urządzenie");
  if (d.adapter !== "HTTP_POLL") throw new AppError("INVALID_STATE", "Token dotyczy tylko urządzeń HTTP_POLL");
  const token = newToken();
  const updated = await prisma.device.update({ where: { id: deviceId }, data: { tokenHash: sha256Hex(token) } });
  await logEvent(prisma, { facilityId: d.facilityId, deviceId, type: "DEVICE_TOKEN_ROTATED", severity: "WARNING", timestamp: at, actorId: user.id, message: "Wygenerowano nowy token urządzenia (poprzedni unieważniony)" });
  return { device: toDevice(updated, at), deviceToken: token };
}

/**
 * [v0.4] Przypisanie urządzenia (np. ESP32) do dowolnego obiektu/strefy bez zmian w kodzie.
 * Zmiana obiektu wymaga strefy z nowego obiektu — urządzenie bez poprawnej strefy psułoby sprawdzanie grantów.
 */
export async function updateDevice(user: User, deviceId: string, input: UpdateDeviceInput, at: Date): Promise<{ device: C.Device }> {
  requireOperator(user);
  const d = await prisma.device.findUnique({ where: { id: deviceId } });
  if (!d) throw err.notFound("Urządzenie");
  const facilityId = input.facilityId ?? d.facilityId;
  const facilityChanged = facilityId !== d.facilityId;
  if (facilityChanged && !input.zoneId) throw err.validation("Zmiana obiektu wymaga wskazania strefy (zoneId) w nowym obiekcie");
  const zoneId = input.zoneId ?? d.zoneId;
  if (facilityChanged || input.zoneId) {
    const zone = await prisma.zone.findUnique({ where: { id: zoneId } });
    if (!zone || zone.facilityId !== facilityId) throw err.validation("Strefa nie należy do wskazanego obiektu");
  }
  const updated = await prisma.device.update({
    where: { id: deviceId },
    data: { facilityId, zoneId, ...(input.name ? { name: input.name } : {}) },
  });
  const moved = facilityChanged || zoneId !== d.zoneId;
  const metadata = { from: { facilityId: d.facilityId, zoneId: d.zoneId }, to: { facilityId, zoneId }, name: input.name ?? null };
  if (moved) {
    // wpis w obu obiektach — audyt widoczny dla starego i nowego obiektu
    for (const fid of new Set([d.facilityId, facilityId])) {
      await logEvent(prisma, { facilityId: fid, deviceId, type: "DEVICE_REASSIGNED", severity: "WARNING", timestamp: at, actorId: user.id, message: `Przeniesiono urządzenie „${updated.name}”: ${d.facilityId}/${d.zoneId} → ${facilityId}/${zoneId}`, metadata });
    }
  } else if (input.name && input.name !== d.name) {
    await logEvent(prisma, { facilityId, deviceId, type: "DEVICE_UPDATED", timestamp: at, actorId: user.id, message: `Zmieniono nazwę urządzenia: „${d.name}” → „${updated.name}”`, metadata });
  }
  return { device: toDevice(updated, at) };
}
