/**
 * [v0.5] npm run db:import-real [-- --dry-run] [-- --days=21]
 *
 * Import prawdziwych szkolnych obiektów sportowych Lublina z prisma/data/lublin-real-facilities.json
 * (OpenStreetMap, ODbL; zdjęcia: metadane Wikimedia Commons). Addytywny i idempotentny:
 *  - nigdy nie zmienia ani nie usuwa wierszy pilota (source = PILOT), użytkowników, rezerwacji, urządzeń, zdarzeń,
 *  - szkoły/obiekty/strefy/zasoby: upsert po id (drugie uruchomienie = 0 zmian),
 *  - okna godzin: tylko brakujące (kolejne uruchomienia „przesuwają” horyzont do przodu),
 *  - zdjęcia zewnętrzne: upsert po (facilityId, externalKey) z zachowaniem `hidden` (decyzja zarządcy),
 *    zdjęć zarządcy (OWNER) import nie dotyka.
 * Godziny i ceny są DEMONSTRACYJNE (szablony poniżej) — nie pochodzą od szkół ani MOSiR.
 * Uwaga: `npm run db:seed` (TRUNCATE … CASCADE) usuwa te dane razem ze zdjęciami — potem uruchom import ponownie.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Prisma, PrismaClient } from "@prisma/client";
import type { SchoolRules } from "../lib/contracts/domain";
import { now } from "../server/clock";
import { addDays, warsawDate, warsawToUtc } from "../server/time";
import { materializeWindows } from "../server/services/admin";

// ---------- Kształt fixture (scripts/build-real-fixture.ts) ----------

export type RealTemplate = "POOL" | "ORLIK" | "PITCH" | "PITCH_TARTAN" | "HALL";

export interface RealFixture {
  version: 1;
  snapshotDate: string;
  dataLicence: { name: string; attribution: string; url: string };
  demoNote: string;
  schools: { id: string; osmRef: string; name: string; shortName: string; addressLabel: string; district: string }[];
  facilities: {
    id: string;
    osmRef: string;
    schoolId: string;
    name: string;
    shortName: string;
    kind: "POOL" | "PITCH" | "HALL";
    lat: number;
    lng: number;
    addressLabel: string;
    addressVerified: boolean;
    link: "inside" | "near";
    dataNote: string;
    template: RealTemplate;
  }[];
  photos: {
    facilityId: string;
    externalKey: string;
    source: "WIKIMEDIA" | "OSM";
    url: string;
    width: number;
    height: number;
    alt: string;
    caption: string | null;
    author: string;
    licence: string;
    licenceUrl: string | null;
    sourceUrl: string | null;
    position: number;
  }[];
}

export const FIXTURE_PATH = path.resolve(__dirname, "../prisma/data/lublin-real-facilities.json");

export function loadFixture(file = FIXTURE_PATH): RealFixture {
  return JSON.parse(readFileSync(file, "utf8")) as RealFixture;
}

// ---------- Szablony demo (lustro pilota) ----------

interface TemplateDef {
  maxPeople: number;
  requiresStaff: boolean;
  bufferMinutes: number;
  zones: [suffix: string, name: string][];
  resource: { suffix: string; name: string; mode: "EXCLUSIVE" | "CAPACITY"; capacity: number; price: number; duration: number; sports: string[] };
}

const PITCH_ZONES: [string, string][] = [["gate", "Brama"], ["field", "Boisko"]];
const TEMPLATES: Record<RealTemplate, TemplateDef> = {
  ORLIK: {
    maxPeople: 22, requiresStaff: false, bufferMinutes: 0, zones: PITCH_ZONES,
    // Orliki są w praktyce bezpłatne — 0 zł także w demo
    resource: { suffix: "full", name: "Boisko (całe)", mode: "EXCLUSIVE", capacity: 22, price: 0, duration: 60, sports: ["FOOTBALL"] },
  },
  PITCH: {
    maxPeople: 22, requiresStaff: false, bufferMinutes: 0, zones: PITCH_ZONES,
    resource: { suffix: "full", name: "Boisko (całe)", mode: "EXCLUSIVE", capacity: 22, price: 6000, duration: 60, sports: ["FOOTBALL"] },
  },
  PITCH_TARTAN: {
    maxPeople: 22, requiresStaff: false, bufferMinutes: 0, zones: PITCH_ZONES,
    resource: { suffix: "full", name: "Boisko (całe)", mode: "EXCLUSIVE", capacity: 22, price: 6000, duration: 60, sports: ["FOOTBALL", "BASKETBALL"] },
  },
  HALL: {
    maxPeople: 30, requiresStaff: false, bufferMinutes: 0, zones: [["entry", "Wejście"], ["hall", "Sala"]],
    resource: { suffix: "main", name: "Sala (cała)", mode: "EXCLUSIVE", capacity: 30, price: 9000, duration: 60, sports: ["VOLLEYBALL", "BASKETBALL", "FUTSAL"] },
  },
  POOL: {
    maxPeople: 30, requiresStaff: true, bufferMinutes: 15, zones: [["entry", "Kasa"], ["pool", "Hala basenowa"]],
    resource: { suffix: "session", name: "Sesja pływania (ratownik)", mode: "CAPACITY", capacity: 30, price: 1500, duration: 45, sports: ["SWIMMING"] },
  },
};

function schoolRules(hasPool: boolean, note: string): SchoolRules {
  return hasPool
    ? { weekdayFrom: "16:00", weekdayTo: "20:00", weekendFrom: "08:00", weekendTo: "14:00", minNoticeHours: 2, closedDuringHolidays: false, notes: note }
    : { weekdayFrom: "16:00", weekdayTo: "21:00", weekendFrom: "09:00", weekendTo: "15:00", minNoticeHours: 2, closedDuringHolidays: false, notes: note };
}

export const WINDOW_REASON = "Okno MOSiR (dane demonstracyjne)";
export const LESSONS_REASON = "Zajęcia lekcyjne";
const OPERATOR_ID = "operator-01";

// ---------- Import ----------

type Counts = { created: number; updated: number; unchanged: number; deleted: number };
export interface ImportSummary {
  dryRun: boolean;
  schools: Counts;
  facilities: Counts;
  zones: Counts;
  resources: Counts;
  photos: Counts;
  windows: { created: number; existing: number; skippedOverlap: number };
}

const zero = (): Counts => ({ created: 0, updated: 0, unchanged: 0, deleted: 0 });

class DryRunRollback extends Error {}

/** Porównanie „czy trzeba UPDATE” — JSON ze stałą kolejnością kluczy (Json z bazy może mieć inną). */
function same(a: unknown, b: unknown): boolean {
  const norm = (v: unknown): unknown =>
    v instanceof Date
      ? v.toISOString()
      : Array.isArray(v)
        ? v.map(norm)
        : v && typeof v === "object"
          ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, norm((v as Record<string, unknown>)[k])]))
          : v;
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

function pick<T extends object>(row: T, keys: string[]): Record<string, unknown> {
  return Object.fromEntries(keys.map((k) => [k, (row as Record<string, unknown>)[k]]));
}

async function upsertRow(
  counts: Counts,
  existing: object | null,
  desired: Record<string, unknown>,
  create: () => Promise<unknown>,
  update: () => Promise<unknown>,
) {
  if (!existing) {
    await create();
    counts.created++;
  } else if (!same(pick(existing, Object.keys(desired)), desired)) {
    await update();
    counts.updated++;
  } else counts.unchanged++;
}

type Db = Prisma.TransactionClient;

/**
 * Twarda blokada: id / osmRef z fixture nie mogą trafić na wiersz pilota ani na obcy wiersz.
 * Sprawdzane PRZED jakimkolwiek zapisem.
 */
async function guard(db: PrismaClient | Db, fx: RealFixture): Promise<void> {
  const fIds = fx.facilities.map((f) => f.id);
  const fRefs = fx.facilities.map((f) => f.osmRef);
  const facilities = await db.facility.findMany({
    where: { OR: [{ id: { in: fIds } }, { osmRef: { in: fRefs } }] },
    select: { id: true, osmRef: true, source: true },
  });
  for (const f of facilities) {
    const want = fx.facilities.find((x) => x.id === f.id);
    if (f.source === "PILOT") throw new Error(`Odmowa: obiekt ${f.id} w bazie ma source=PILOT — import nie nadpisuje pilota`);
    if (!want || want.osmRef !== f.osmRef) throw new Error(`Odmowa: kolizja id/osmRef obiektu ${f.id} (${f.osmRef})`);
  }
  const sIds = fx.schools.map((s) => s.id);
  const schools = await db.school.findMany({
    where: { OR: [{ id: { in: sIds } }, { osmRef: { in: fx.schools.map((s) => s.osmRef) } }] },
    select: { id: true, osmRef: true },
  });
  for (const s of schools) {
    const want = fx.schools.find((x) => x.id === s.id);
    // szkoła bez osmRef = pilot albo utworzona przez operatora — nie ruszamy
    if (!s.osmRef || !want || want.osmRef !== s.osmRef) throw new Error(`Odmowa: kolizja szkoły ${s.id} (osmRef=${s.osmRef ?? "brak"})`);
  }
  const zoneIds = fx.facilities.flatMap((f) => TEMPLATES[f.template].zones.map(([sfx]) => `${f.id}-z-${sfx}`));
  const resIds = fx.facilities.map((f) => `${f.id}-${TEMPLATES[f.template].resource.suffix}`);
  const foreignZone = await db.zone.findFirst({ where: { id: { in: zoneIds }, facility: { source: "PILOT" } }, select: { id: true } });
  const foreignRes = await db.resource.findFirst({ where: { id: { in: resIds }, facility: { source: "PILOT" } }, select: { id: true } });
  if (foreignZone || foreignRes) throw new Error(`Odmowa: strefa/zasób ${foreignZone?.id ?? foreignRes?.id} należy do pilota`);
  for (const f of fx.facilities) if (!fx.schools.some((s) => s.id === f.schoolId)) throw new Error(`Fixture: brak szkoły ${f.schoolId}`);
}

/**
 * Chwila zapisu: zegar serwera (DEMO_CLOCK_START honorowany), ale nie wcześniej niż chwila zrzutu benchmarku —
 * benchmark liczy tylko zasoby/okna z createdAt ≤ zrzut, więc import nie może zmienić jego wyniku.
 */
async function writeInstant(db: PrismaClient, at: Date): Promise<Date> {
  const info = await db.seedInfo.findUnique({ where: { id: 1 } });
  if (!info) return at;
  const snapshot = warsawToUtc(info.anchorDate, "08:00").getTime();
  return new Date(Math.max(at.getTime(), snapshot + 60_000));
}

async function importSchools(db: Db, fx: RealFixture, s: ImportSummary) {
  for (const sc of fx.schools) {
    const hasPool = fx.facilities.some((f) => f.schoolId === sc.id && f.kind === "POOL");
    const desired = {
      name: sc.name,
      shortName: sc.shortName,
      district: sc.district,
      addressLabel: sc.addressLabel,
      osmRef: sc.osmRef,
      rules: schoolRules(hasPool, fx.demoNote),
    };
    const existing = await db.school.findUnique({ where: { id: sc.id } });
    const data = { ...desired, rules: desired.rules as unknown as Prisma.InputJsonValue };
    await upsertRow(s.schools, existing, desired, () => db.school.create({ data: { id: sc.id, ...data } }), () => db.school.update({ where: { id: sc.id }, data }));
  }
}

async function importFacility(db: Db, fx: RealFixture, f: RealFixture["facilities"][number], at: Date, opts: { days: number }, s: ImportSummary) {
  const t = TEMPLATES[f.template];
  const desired = {
    schoolId: f.schoolId,
    name: f.name,
    kind: f.kind,
    status: "ACTIVE" as const,
    statusReason: null,
    addressLabel: f.addressLabel,
    lat: f.lat,
    lng: f.lng,
    maxPeople: t.maxPeople,
    requiresStaff: t.requiresStaff,
    bufferMinutes: t.bufferMinutes,
    bookingMode: "INSTANT" as const,
    // bez klucza stepFreeAccess — nie wiemy, więc nie twierdzimy
    accessibility: { notes: "Brak danych o dostępności (OSM)" },
    source: "OSM" as const,
    osmRef: f.osmRef,
    shortName: f.shortName,
    dataNote: f.dataNote,
    addressVerified: f.addressVerified,
  };
  const existing = await db.facility.findUnique({ where: { id: f.id } });
  await upsertRow(
    s.facilities,
    existing,
    desired,
    // createdAt tylko przy wstawieniu — ponowny import nie zmienia historii
    () => db.facility.create({ data: { id: f.id, ...desired, createdAt: at } }),
    () => db.facility.update({ where: { id: f.id }, data: desired }),
  );

  const zoneIds: string[] = [];
  for (const [sfx, name] of t.zones) {
    const id = `${f.id}-z-${sfx}`;
    zoneIds.push(id);
    const z = await db.zone.findUnique({ where: { id } });
    if (z && z.facilityId !== f.id) throw new Error(`Strefa ${id} należy do ${z.facilityId}`);
    await upsertRow(s.zones, z, { name }, () => db.zone.create({ data: { id, facilityId: f.id, name } }), () => db.zone.update({ where: { id }, data: { name } }));
  }

  const r = t.resource;
  const resourceId = `${f.id}-${r.suffix}`;
  const rDesired = {
    name: r.name,
    mode: r.mode,
    capacity: r.capacity,
    priceGrossGrosze: r.price,
    durationMinutes: r.duration,
    requiredZoneIds: zoneIds,
    sports: r.sports,
  };
  const existingRes = await db.resource.findUnique({ where: { id: resourceId } });
  if (existingRes && existingRes.facilityId !== f.id) throw new Error(`Zasób ${resourceId} należy do ${existingRes.facilityId}`);
  await upsertRow(
    s.resources,
    existingRes,
    rDesired,
    () => db.resource.create({ data: { id: resourceId, facilityId: f.id, ...rDesired, createdAt: at } }),
    () => db.resource.update({ where: { id: resourceId }, data: rDesired }),
  );

  // Okna MOSiR (OPERATOR) wg reguł szkoły + lekcje (SCHOOL) w dni robocze — [dziś−1, dziś+days]
  const school = fx.schools.find((x) => x.id === f.schoolId)!;
  const rules = schoolRules(fx.facilities.some((x) => x.schoolId === school.id && x.kind === "POOL"), fx.demoNote);
  const from = addDays(warsawDate(at), -1);
  const days = opts.days + 2;
  const weekly = [{ weekdays: [1, 2, 3, 4, 5], from: rules.weekdayFrom, to: rules.weekdayTo }];
  if (rules.weekendFrom && rules.weekendTo) weekly.push({ weekdays: [6, 7], from: rules.weekendFrom, to: rules.weekendTo });
  for (const w of [
    await materializeWindows(db, { resourceIds: [resourceId], from, days, weekly, type: "OPERATOR", reason: WINDOW_REASON, createdById: OPERATOR_ID, at, onOverlap: "skip" }),
    await materializeWindows(db, { resourceIds: [resourceId], from, days, weekly: [{ weekdays: [1, 2, 3, 4, 5], from: "07:30", to: "15:00" }], type: "SCHOOL", reason: LESSONS_REASON, createdById: null, at, onOverlap: "skip" }),
  ]) {
    s.windows.created += w.created;
    s.windows.existing += w.skippedExisting;
    s.windows.skippedOverlap += w.skippedOverlap;
  }

  // Zdjęcia zewnętrzne — OWNER poza zasięgiem importu
  const wanted = fx.photos.filter((p) => p.facilityId === f.id);
  const current = await db.facilityPhoto.findMany({
    where: { facilityId: f.id, source: { not: "OWNER" } },
    select: { id: true, externalKey: true, source: true, url: true, mime: true, width: true, height: true, author: true, licence: true, licenceUrl: true, sourceUrl: true, position: true },
  });
  for (const p of wanted) {
    const row = current.find((c) => c.externalKey === p.externalKey) ?? null;
    // alt/caption ustawiamy tylko przy wstawieniu (zarządca może je poprawić); hidden nigdy nie nadpisujemy
    const pDesired = {
      source: p.source,
      url: p.url,
      mime: /\.png$/i.test(p.url) ? "image/png" : "image/jpeg",
      width: p.width,
      height: p.height,
      author: p.author,
      licence: p.licence,
      licenceUrl: p.licenceUrl,
      sourceUrl: p.sourceUrl,
      position: p.position,
    };
    await upsertRow(
      s.photos,
      row,
      pDesired,
      () => db.facilityPhoto.create({ data: { facilityId: f.id, externalKey: p.externalKey, alt: p.alt, caption: p.caption, ...pDesired, createdAt: at } }),
      () => db.facilityPhoto.update({ where: { id: row!.id }, data: pDesired }),
    );
  }
  const keep = new Set(wanted.map((p) => p.externalKey));
  const stale = current.filter((c) => !c.externalKey || !keep.has(c.externalKey)).map((c) => c.id);
  if (stale.length) {
    const del = await db.facilityPhoto.deleteMany({ where: { id: { in: stale }, source: { not: "OWNER" } } });
    s.photos.deleted += del.count;
  }
}

/**
 * Import fixture do bazy wskazanej przez `prisma`. Jedna transakcja na obiekt (szkoły — osobna, wcześniej).
 * dryRun: wszystko w jednej transakcji wycofanej na końcu — liczniki są prawdziwe, baza bez zmian.
 */
export async function importReal(
  prisma: PrismaClient,
  fx: RealFixture,
  opts: { days?: number; dryRun?: boolean; at?: Date } = {},
): Promise<ImportSummary> {
  if (fx.version !== 1) throw new Error(`Nieznana wersja fixture: ${fx.version}`);
  const days = opts.days ?? 21;
  if (!Number.isInteger(days) || days < 1 || days > 90) throw new Error("--days musi być liczbą 1–90");
  await guard(prisma, fx);
  const at = await writeInstant(prisma, opts.at ?? now());
  const s: ImportSummary = {
    dryRun: !!opts.dryRun,
    schools: zero(),
    facilities: zero(),
    zones: zero(),
    resources: zero(),
    photos: zero(),
    windows: { created: 0, existing: 0, skippedOverlap: 0 },
  };
  const txOpts = { timeout: 120_000, maxWait: 20_000 };
  if (opts.dryRun) {
    try {
      await prisma.$transaction(async (tx) => {
        await importSchools(tx, fx, s);
        for (const f of fx.facilities) await importFacility(tx, fx, f, at, { days }, s);
        throw new DryRunRollback();
      }, txOpts);
    } catch (e) {
      if (!(e instanceof DryRunRollback)) throw e;
    }
    return s;
  }
  await prisma.$transaction((tx) => importSchools(tx, fx, s), txOpts);
  for (const f of fx.facilities) await prisma.$transaction((tx) => importFacility(tx, fx, f, at, { days }, s), txOpts);
  return s;
}

// ---------- CLI ----------

function dbLabel(url: string | undefined): string {
  try {
    const u = new URL(url ?? "");
    return `${u.hostname}:${u.port || "5432"}/${u.pathname.replace(/^\//, "")}`;
  } catch {
    return "(nieznana baza)";
  }
}

async function main() {
  const { config: loadEnv } = await import("../tests/load-env");
  loadEnv();
  const dryRun = process.argv.includes("--dry-run");
  const daysArg = process.argv.find((a) => a.startsWith("--days="));
  const days = daysArg ? Number(daysArg.slice("--days=".length)) : 21;
  const { prisma } = await import("../server/db");
  console.log(`Baza: ${dbLabel(process.env.DATABASE_URL)}${dryRun ? " (DRY RUN — bez zapisu)" : ""}`);
  const fx = loadFixture();
  console.log(`Fixture: ${fx.schools.length} szkół, ${fx.facilities.length} obiektów, ${fx.photos.length} zdjęć (OSM ${fx.snapshotDate}, ${fx.dataLicence.name})`);
  try {
    const s = await importReal(prisma, fx, { days, dryRun });
    const row = (name: string, c: Counts) => console.log(`  ${name.padEnd(11)} utworzono ${c.created}, zaktualizowano ${c.updated}, bez zmian ${c.unchanged}${c.deleted ? `, usunięto ${c.deleted}` : ""}`);
    row("szkoły", s.schools);
    row("obiekty", s.facilities);
    row("strefy", s.zones);
    row("zasoby", s.resources);
    row("zdjęcia", s.photos);
    console.log(`  okna       utworzono ${s.windows.created}, istniało ${s.windows.existing}${s.windows.skippedOverlap ? `, pominięto kolidujące ${s.windows.skippedOverlap}` : ""}`);
    console.log("Godziny i ceny to dane demonstracyjne. Dane obiektów: © Współtwórcy OpenStreetMap (ODbL).");
  } finally {
    await prisma.$disconnect();
  }
}

// Uruchomienie jako skrypt (tsx), a nie import z testu
if (process.argv[1] && /import-real-facilities\.ts$/.test(process.argv[1])) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
