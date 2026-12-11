/**
 * [v0.4] SPORTGRID CONTROL — automatyzacje oświetlenia i „tick” schedulera.
 *
 * Dlaczego tak:
 *  - Każde wykonanie to wiersz AutomationRun z unikalnym (automationId, slotKey) wstawianym NAJPIERW —
 *    równoległe ticki (setInterval, polling ESP32, odczyt panelu) nie odpalą automatyzacji dwa razy.
 *  - Wykonanie zawsze przechodzi przez to samo polecenie DeviceCommand co ręczne sterowanie — wynik
 *    (ACKED/FAILED/EXPIRED) pochodzi wyłącznie z ACK urządzenia lub TTL, nigdy nie jest zakładany.
 *  - Harmonogram liczony w Europe/Warsaw względem zegara serwera (DEMO_CLOCK_START), nie zegara ESP32.
 */
import type { Automation, AutomationRun, Device, DeviceOutput, User } from "@prisma/client";
import type * as Ctl from "@/lib/contracts/control";
import { prisma } from "../db";
import { config } from "../config";
import { AppError, err } from "../errors";
import { addDays, warsawDate, warsawToUtc } from "../time";
import { isDeviceOnline } from "../mappers";
import { logEvent } from "./events";
import { activeCommandFor, expireDeviceCommands, insertCommand, toControlCommands } from "./control";

/** Okno nadrabiania harmonogramu — restart serwera tuż po godzinie nie gubi wyłączenia. */
export const SCHEDULE_CATCHUP_MS = 15 * 60_000;

type AutomationFull = Automation & { output: DeviceOutput & { device: Device } };
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

// ---------------- DTO ----------------

async function toRunDtos(runs: AutomationRun[]): Promise<Ctl.AutomationRunDto[]> {
  const ids = runs.map((r) => r.commandId).filter((x): x is string => Boolean(x));
  const cmds = ids.length ? await toControlCommands(await prisma.deviceCommand.findMany({ where: { id: { in: ids } } })) : [];
  const byId = new Map(cmds.map((c) => [c.id, c]));
  return runs.map((r) => ({
    id: r.id,
    automationId: r.automationId,
    slotKey: r.slotKey,
    trigger: r.trigger as Ctl.AutomationTrigger,
    firedAt: r.firedAt.toISOString(),
    commandId: r.commandId,
    result: r.result,
    reason: r.reason,
    command: r.commandId ? (byId.get(r.commandId) ?? null) : null,
  }));
}

/** Najbliższe uruchomienie harmonogramu (dziś, jeśli slot jeszcze przed nami lub w oknie i nieodpalony). */
async function nextRunAt(a: Automation, at: Date): Promise<string | null> {
  if (a.kind !== "SCHEDULE" || !a.timeOfDay || !a.enabled) return null;
  const today = warsawDate(at);
  const slot = warsawToUtc(today, a.timeOfDay);
  if (at.getTime() < slot.getTime() + SCHEDULE_CATCHUP_MS) {
    const done = await prisma.automationRun.findUnique({ where: { automationId_slotKey: { automationId: a.id, slotKey: today } } });
    if (!done) return slot.toISOString();
  }
  return warsawToUtc(addDays(today, 1), a.timeOfDay).toISOString();
}

async function toAutomationDto(a: Automation & { output: DeviceOutput }, at: Date): Promise<Ctl.AutomationDto> {
  const last = await prisma.automationRun.findFirst({ where: { automationId: a.id }, orderBy: [{ firedAt: "desc" }, { id: "desc" }] });
  return {
    id: a.id,
    outputId: a.outputId,
    outputKey: a.output.key,
    deviceId: a.output.deviceId,
    name: a.name,
    kind: a.kind,
    timeOfDay: a.timeOfDay,
    onLongerThanMin: a.onLongerThanMin,
    requireNoBooking: a.requireNoBooking,
    action: "OFF",
    baselineOnMin: a.baselineOnMin,
    enabled: a.enabled,
    lastRunAt: iso(a.lastRunAt),
    lastRun: last ? (await toRunDtos([last]))[0] : null,
    nextRunAt: await nextRunAt(a, at),
  };
}

export async function listAutomations(q: { deviceId?: string }, at: Date): Promise<Ctl.AutomationDto[]> {
  const autos = await prisma.automation.findMany({
    where: q.deviceId ? { output: { deviceId: q.deviceId } } : {},
    include: { output: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const res: Ctl.AutomationDto[] = [];
  for (const a of autos) res.push(await toAutomationDto(a, at));
  return res;
}

// ---------------- CRUD ----------------

function checkKind(kind: Ctl.AutomationKind, timeOfDay: string | null | undefined, onLongerThanMin: number | null | undefined) {
  if (kind === "SCHEDULE" && !timeOfDay) throw err.validation("Harmonogram wymaga godziny (timeOfDay HH:MM)");
  if (kind === "RULE" && !onLongerThanMin) throw err.validation("Reguła wymaga onLongerThanMin (minuty)");
}

export async function createAutomation(user: User, body: Ctl.CreateAutomationInput, at: Date): Promise<Ctl.AutomationResponse> {
  const output = await prisma.deviceOutput.findUnique({ where: { id: body.outputId }, include: { device: true } });
  if (!output) throw err.notFound("Wyjście");
  // automatyzacja tylko wyłącza światło — nigdy nie steruje zamkiem
  if (output.kind !== "LIGHT") throw err.validation("Automatyzacje obsługują tylko wyjścia LIGHT", { reason: "WRONG_ACTION_FOR_KIND" });
  checkKind(body.kind, body.timeOfDay, body.onLongerThanMin);
  const a = await prisma.automation.create({
    data: {
      outputId: output.id,
      name: body.name,
      kind: body.kind,
      timeOfDay: body.kind === "SCHEDULE" ? body.timeOfDay! : null,
      onLongerThanMin: body.kind === "RULE" ? body.onLongerThanMin! : null,
      requireNoBooking: body.requireNoBooking ?? false,
      baselineOnMin: body.baselineOnMin ?? 60,
      enabled: body.enabled ?? true,
      createdById: user.id,
      // zegar serwera (demo/test), nie zegar bazy — harmonogram porównuje createdAt ze slotem
      createdAt: at,
    },
    include: { output: true },
  });
  await logEvent(prisma, {
    facilityId: output.device.facilityId,
    type: "AUTOMATION_CONFIGURED",
    timestamp: at,
    actorId: user.id,
    deviceId: output.deviceId,
    message: `Utworzono automatyzację „${a.name}” (${a.kind === "SCHEDULE" ? `codziennie o ${a.timeOfDay}` : `gdy włączone > ${a.onLongerThanMin} min`}) dla GPIO ${output.gpio}`,
    metadata: { automationId: a.id, outputId: output.id, kind: a.kind, timeOfDay: a.timeOfDay, onLongerThanMin: a.onLongerThanMin, requireNoBooking: a.requireNoBooking },
  });
  return { automation: await toAutomationDto(a, at) };
}

export async function updateAutomation(user: User, id: string, patch: Ctl.UpdateAutomationInput, at: Date): Promise<Ctl.AutomationResponse> {
  const a = await prisma.automation.findUnique({ where: { id }, include: { output: { include: { device: true } } } });
  if (!a) throw err.notFound("Automatyzacja");
  const timeOfDay = patch.timeOfDay !== undefined ? patch.timeOfDay : a.timeOfDay;
  const onLonger = patch.onLongerThanMin !== undefined ? patch.onLongerThanMin : a.onLongerThanMin;
  checkKind(a.kind, timeOfDay, onLonger);
  const updated = await prisma.automation.update({
    where: { id },
    data: {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.timeOfDay !== undefined ? { timeOfDay: patch.timeOfDay } : {}),
      ...(patch.onLongerThanMin !== undefined ? { onLongerThanMin: patch.onLongerThanMin } : {}),
      ...(patch.requireNoBooking !== undefined ? { requireNoBooking: patch.requireNoBooking } : {}),
      ...(patch.baselineOnMin !== undefined ? { baselineOnMin: patch.baselineOnMin } : {}),
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
    },
    include: { output: true },
  });
  await logEvent(prisma, {
    facilityId: a.output.device.facilityId,
    type: "AUTOMATION_CONFIGURED",
    timestamp: at,
    actorId: user.id,
    deviceId: a.output.deviceId,
    message:
      patch.enabled !== undefined && patch.enabled !== a.enabled
        ? `Automatyzacja „${updated.name}” ${updated.enabled ? "włączona" : "wyłączona"}`
        : `Zmieniono automatyzację „${updated.name}”`,
    metadata: { automationId: id, changes: patch as Record<string, unknown> },
  });
  return { automation: await toAutomationDto(updated, at) };
}

export async function listRuns(id: string, limit: number): Promise<Ctl.AutomationRunsResponse> {
  const a = await prisma.automation.findUnique({ where: { id }, select: { id: true } });
  if (!a) throw err.notFound("Automatyzacja");
  const runs = await prisma.automationRun.findMany({ where: { automationId: id }, orderBy: [{ firedAt: "desc" }, { id: "desc" }], take: limit });
  return { items: await toRunDtos(runs) };
}

// ---------------- Wykonanie ----------------

/** Czy w strefie urządzenia trwa teraz potwierdzona rezerwacja (nie gasimy światła ćwiczącym). */
async function activeBookingInZone(device: Device, at: Date): Promise<boolean> {
  const n = await prisma.booking.count({
    where: {
      status: "CONFIRMED",
      startAt: { lte: at },
      endAt: { gt: at },
      resource: { facilityId: device.facilityId, requiredZoneIds: { has: device.zoneId } },
    },
  });
  return n > 0;
}

/**
 * Jedno wykonanie automatyzacji dla slotu. Zwraca null, gdy slot już był obsłużony (unikalność).
 * SKIPPED też jest zapisywane (wiersz + zdarzenie) — każde wykonanie zostawia ślad w bazie.
 */
export async function executeAutomation(a: AutomationFull, slotKey: string, trigger: Ctl.AutomationTrigger, at: Date, actorId: string | null = null): Promise<AutomationRun | null> {
  // wstawienie slotu jako pierwsze (ON CONFLICT DO NOTHING): kto wstawił, ten wykonuje; reszta wychodzi.
  // Bez wyjątku P2002 — tick co 5 s w oknie nadrabiania nie zaśmieca logów błędami.
  const ins = await prisma.automationRun.createMany({
    data: [{ automationId: a.id, slotKey, trigger, firedAt: at, result: "PENDING" }],
    skipDuplicates: true,
  });
  if (ins.count === 0) return null;
  const run = await prisma.automationRun.findUniqueOrThrow({ where: { automationId_slotKey: { automationId: a.id, slotKey } } });
  const output = a.output;
  const device = output.device;
  try {
    let skip: string | null = null;
    if (!output.enabled) skip = "OUTPUT_DISABLED";
    else if (device.adapter !== "HTTP_POLL") skip = "NOT_HTTP_POLL";
    else if (a.requireNoBooking && (await activeBookingInZone(device, at))) skip = "ACTIVE_BOOKING";
    await expireDeviceCommands(at, device.id);
    return await fireRun(a, run, slotKey, trigger, skip, at, actorId);
  } catch (e) {
    // wiersz slotu już istnieje — nie może zostać na zawsze PENDING bez polecenia; zapisujemy porażkę
    await prisma.automationRun.updateMany({ where: { id: run.id, result: "PENDING", commandId: null }, data: { result: "FAILED", reason: "INTERNAL_ERROR" } });
    throw e;
  }
}

async function fireRun(a: AutomationFull, run: AutomationRun, slotKey: string, trigger: Ctl.AutomationTrigger, skip: string | null, at: Date, actorId: string | null): Promise<AutomationRun> {
  const output = a.output;
  const device = output.device;
  const final = await prisma.$transaction(
    async (tx) => {
      let reason = skip;
      let commandId: string | null = null;
      if (!reason) {
        await tx.$queryRaw`SELECT id FROM "DeviceOutput" WHERE id = ${output.id} FOR UPDATE`;
        const fresh = await tx.deviceOutput.findUniqueOrThrow({ where: { id: output.id } });
        if (await activeCommandFor(tx, output.id)) reason = "COMMAND_IN_PROGRESS";
        // tylko na podstawie stanu ZGŁOSZONEGO — nieznany/ON => wysyłamy OFF i czekamy na ACK
        else if (fresh.reportedState === "OFF") reason = "ALREADY_OFF";
        else {
          const c = await insertCommand(tx, {
            device,
            output: fresh,
            action: "SET_OUTPUT",
            desiredState: "OFF",
            durationMs: null,
            requestId: `auto:${a.id}:${slotKey}`,
            source: "AUTOMATION",
            actorId,
            automationId: a.id,
            automationName: a.name,
            at,
          });
          commandId = c.id;
        }
      }
      const r = await tx.automationRun.update({
        where: { id: run.id },
        data: reason ? { result: "SKIPPED", reason } : { commandId },
      });
      await tx.automation.update({ where: { id: a.id }, data: { lastRunAt: at } });
      await logEvent(tx, {
        facilityId: device.facilityId,
        type: "AUTOMATION_FIRED",
        timestamp: at,
        actorId,
        deviceId: device.id,
        message: reason
          ? `Automatyzacja „${a.name}” pominięta (${reason})`
          : `Automatyzacja „${a.name}”: wysłano wyłączenie GPIO ${output.gpio} — czeka na potwierdzenie ESP32`,
        metadata: { automationId: a.id, runId: run.id, slotKey, trigger, commandId, result: reason ? "SKIPPED" : "PENDING", reason },
      });
      return r;
    },
    { timeout: 15_000, maxWait: 10_000 },
  );
  return final;
}

/** „Uruchom teraz (test)” — ta sama ścieżka co harmonogram; slot z requestId => idempotentne. */
export async function runAutomationNow(user: User, id: string, requestId: string, at: Date): Promise<Ctl.AutomationRunResponse> {
  const a = await prisma.automation.findUnique({ where: { id }, include: { output: { include: { device: true } } } });
  if (!a) throw err.notFound("Automatyzacja");
  const slotKey = `manual:${requestId}`;
  const run =
    (await executeAutomation(a, slotKey, "MANUAL_TEST", at, user.id)) ??
    (await prisma.automationRun.findUnique({ where: { automationId_slotKey: { automationId: id, slotKey } } }));
  if (!run) throw new AppError("INVALID_STATE", "Nie udało się zarejestrować wykonania");
  return { run: (await toRunDtos([run]))[0] };
}

/** Początek bieżącej serii „ON”: ostatnia zgłoszona zmiana na ON (zdarzenie), awaryjnie reportedAt. */
async function onSince(o: DeviceOutput): Promise<Date | null> {
  const evt = await prisma.event.findFirst({
    where: {
      deviceId: o.deviceId,
      type: "OUTPUT_STATE_CHANGED",
      AND: [{ metadata: { path: ["outputId"], equals: o.id } }, { metadata: { path: ["to"], equals: "ON" } }],
    },
    orderBy: [{ timestamp: "desc" }, { id: "desc" }],
  });
  return evt?.timestamp ?? o.reportedAt;
}

/** Slot do odpalenia teraz (null = nic do zrobienia). */
async function dueSlot(a: AutomationFull, at: Date): Promise<string | null> {
  if (a.kind === "SCHEDULE") {
    if (!a.timeOfDay) return null;
    const today = warsawDate(at);
    const slot = warsawToUtc(today, a.timeOfDay);
    const t = at.getTime();
    if (t < slot.getTime() || t >= slot.getTime() + SCHEDULE_CATCHUP_MS) return null;
    // automatyzacja utworzona po godzinie slotu nie gasi „wstecz” w dniu utworzenia
    if (a.createdAt.getTime() > slot.getTime()) return null;
    return today;
  }
  if (!a.onLongerThanMin || a.output.reportedState !== "ON") return null;
  // reguła bazuje na stanie ZGŁOSZONYM — przy ESP32 offline jest on nieaktualny, a polecenie i tak by wygasło.
  // Nie zużywamy slotu: reguła odpali, gdy płytka wróci i nadal zgłasza ON.
  if (!isDeviceOnline(a.output.device, at)) return null;
  const since = await onSince(a.output);
  if (!since || at.getTime() - since.getTime() < a.onLongerThanMin * 60_000) return null;
  return `on:${since.toISOString()}`;
}

/** Przejścia online→offline: jedno zdarzenie DEVICE_OFFLINE na utratę łącza (strażnik offlineLoggedAt). */
async function detectOffline(at: Date, deviceId?: string) {
  const cutoff = new Date(at.getTime() - config.deviceOfflineAfterMs);
  const stale = await prisma.deviceRuntime.findMany({
    where: { offlineLoggedAt: null, ...(deviceId ? { deviceId } : {}), device: { adapter: "HTTP_POLL", lastSeenAt: { lt: cutoff } } },
    include: { device: true },
  });
  for (const r of stale) {
    const u = await prisma.deviceRuntime.updateMany({ where: { deviceId: r.deviceId, offlineLoggedAt: null }, data: { offlineLoggedAt: at } });
    if (!u.count) continue;
    await logEvent(prisma, {
      facilityId: r.device.facilityId,
      type: "DEVICE_OFFLINE",
      severity: "CRITICAL",
      timestamp: at,
      deviceId: r.deviceId,
      message: `Brak komunikacji z ESP32 od ${r.device.lastSeenAt?.toISOString() ?? "—"} — rzeczywisty stan wyjść nieznany`,
      metadata: { lastSeenAt: iso(r.device.lastSeenAt), offlineAfterMs: config.deviceOfflineAfterMs },
    });
  }
}

/**
 * Tick CONTROL: wygaszanie TTL → detekcja offline → automatyzacje. Wywoływany z setInterval (instrumentation.ts),
 * z pollingu ESP32 (?v=2) i z odczytów panelu. Podwójne wywołanie jest nieszkodliwe (unikalne sloty, strażniki statusu).
 */
export async function runControlTick(at: Date, opts: { deviceId?: string } = {}): Promise<{ expired: number; fired: number }> {
  const expired = await expireDeviceCommands(at, opts.deviceId);
  await detectOffline(at, opts.deviceId);
  const autos = await prisma.automation.findMany({
    where: { enabled: true, ...(opts.deviceId ? { output: { deviceId: opts.deviceId } } : {}) },
    include: { output: { include: { device: true } } },
  });
  let fired = 0;
  for (const a of autos) {
    try {
      const slot = await dueSlot(a, at);
      if (!slot) continue;
      if (await executeAutomation(a, slot, a.kind === "SCHEDULE" ? "SCHEDULE" : "RULE", at)) fired++;
    } catch (e) {
      // jedna wadliwa automatyzacja nie blokuje pozostałych ani pollingu urządzenia
      console.error("[control-tick] automation", a.id, e instanceof Error ? e.message : e);
    }
  }
  return { expired, fired };
}
