/**
 * [v0.5] Import prawdziwych obiektów (OSM) na bazie testowej: idempotencja, nienaruszalność pilota,
 * niezmienny benchmark, zachowanie decyzji zarządcy (hidden, zdjęcia OWNER). Po teście sprzątamy wiersze OSM,
 * żeby inne pliki (np. „5 szkół”) były zielone niezależnie od kolejności.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { stableBenchmark } from "@/server/services/optimizer";
import * as facilities from "@/app/api/v1/facilities/route";
import * as photosRoute from "@/app/api/v1/facilities/[id]/photos/route";
import * as availability from "@/app/api/v1/availability/route";
import * as bench from "@/app/api/v1/optimizer/benchmark/route";
import { importReal, loadFixture, type RealFixture } from "@/scripts/import-real-facilities";
import { call, day, seedTestDb } from "./helpers";
import { warsawToUtc } from "@/server/time";

const fx = loadFixture();
const PILOT = ["hall-01", "hall-02", "pitch-01", "pitch-02", "pool-01"];

async function pilotSnapshot() {
  const rows = await prisma.facility.findMany({
    where: { id: { in: PILOT } },
    include: { resources: { orderBy: { id: "asc" } }, zones: { orderBy: { id: "asc" } }, school: true },
    orderBy: { id: "asc" },
  });
  const blocks = await prisma.scheduleBlock.groupBy({ by: ["resourceId"], where: { resource: { facilityId: { in: PILOT } } }, _count: true, orderBy: { resourceId: "asc" } });
  const counts = { bookings: await prisma.booking.count(), devices: await prisma.device.count(), users: await prisma.user.count(), events: await prisma.event.count() };
  return { rows, blocks, counts };
}

async function cleanupOsm() {
  const ids = (await prisma.facility.findMany({ where: { source: "OSM" }, select: { id: true } })).map((f) => f.id);
  await prisma.scheduleBlock.deleteMany({ where: { resource: { facilityId: { in: ids } } } });
  await prisma.resource.deleteMany({ where: { facilityId: { in: ids } } });
  await prisma.zone.deleteMany({ where: { facilityId: { in: ids } } });
  await prisma.event.deleteMany({ where: { facilityId: { in: ids } } });
  await prisma.facility.deleteMany({ where: { id: { in: ids } } }); // zdjęcia: ON DELETE CASCADE
  await prisma.school.deleteMany({ where: { osmRef: { not: null } } });
}

let pilotBefore: Awaited<ReturnType<typeof pilotSnapshot>>;
let benchBefore: unknown;
let catalogBefore: any[];

beforeAll(async () => {
  await seedTestDb();
  pilotBefore = await pilotSnapshot();
  benchBefore = stableBenchmark((await call(bench.GET, { as: "operator-01" })).body);
  catalogBefore = (await call(facilities.GET)).body.items;
});

afterAll(async () => {
  await cleanupOsm();
});

describe("import prawdziwych obiektów (OSM)", () => {
  it("fixture: 29 obiektów, 24 szkoły, 15 zdjęć; bez AQUA i Etat; bez tokenu „105”", () => {
    expect(fx.facilities).toHaveLength(29);
    expect(fx.schools).toHaveLength(24);
    expect(fx.photos).toHaveLength(15);
    const refs = fx.facilities.map((f) => f.osmRef);
    expect(refs).not.toContain("way/319495001");
    expect(refs).not.toContain("way/1550787217");
    const texts = [...fx.facilities, ...fx.schools].flatMap((r) => [r.name, r.shortName, r.addressLabel]);
    expect(texts.filter((t) => t.includes("105"))).toEqual([]);
    expect(new Set(fx.facilities.map((f) => f.shortName)).size).toBe(29);
    for (const p of fx.photos) {
      expect(p.author.length).toBeGreaterThan(0);
      expect(p.licenceUrl).toMatch(/^https:\/\/creativecommons\.org\//);
      expect(p.sourceUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(p.url).not.toMatch(/utm_/);
    }
  });

  it("pierwszy import tworzy wszystko; drugi = 0 zmian", async () => {
    const first = await importReal(prisma, fx, { days: 21 });
    expect(first.schools.created).toBe(24);
    expect(first.facilities.created).toBe(29);
    expect(first.resources.created).toBe(29);
    expect(first.zones.created).toBe(58);
    expect(first.photos.created).toBe(15);
    expect(first.windows.created).toBeGreaterThan(29 * 20);
    const second = await importReal(prisma, fx, { days: 21 });
    for (const k of ["schools", "facilities", "zones", "resources", "photos"] as const) {
      expect(second[k], k).toMatchObject({ created: 0, updated: 0, deleted: 0 });
    }
    expect(second.windows.created).toBe(0);
    expect(second.windows.existing).toBe(first.windows.created);
  });

  it("dry-run nic nie zapisuje", async () => {
    const before = await prisma.scheduleBlock.count();
    const s = await importReal(prisma, fx, { days: 30, dryRun: true });
    expect(s.dryRun).toBe(true);
    expect(s.windows.created).toBeGreaterThan(0); // dłuższy horyzont = nowe okna… wycofane
    expect(await prisma.scheduleBlock.count()).toBe(before);
  });

  it("pilot nietknięty, benchmark identyczny, katalog: pilot bez zmian + 29 obiektów OSM", async () => {
    expect(await pilotSnapshot()).toEqual(pilotBefore);
    expect(stableBenchmark((await call(bench.GET, { as: "operator-01" })).body)).toEqual(benchBefore);
    const items = (await call(facilities.GET)).body.items as any[];
    expect(items).toHaveLength(34);
    for (const p of catalogBefore) expect(items.find((f) => f.id === p.id)).toEqual(p);
    const pool = items.find((f) => f.id === "osm-way-636550083");
    expect(pool).toMatchObject({
      shortName: "Basen SP 30",
      kind: "POOL",
      origin: { source: "OSM", osmRef: "way/636550083", osmUrl: "https://www.openstreetmap.org/way/636550083", addressVerified: true },
    });
    expect(pool.origin.dataNote).toContain("dane demonstracyjne");
    expect(pool.cover).toMatchObject({ source: "WIKIMEDIA", attribution: { author: "Anaraga", licence: "CC BY-SA 4.0" } });
    expect(pool.accessibility).toEqual({ notes: "Brak danych o dostępności (OSM)" });
    const unverified = items.filter((f) => f.origin.source === "OSM" && !f.origin.addressVerified).map((f) => f.addressLabel);
    expect(unverified).toEqual(["Lublin", "Lublin", "Lublin"]);
    expect(items.find((f) => f.id === "osm-way-170420090").origin.dataNote).toContain("na podstawie odległości");
  });

  it("zdjęcia SP30 z atrybucją; obiekt OSM ma wolne terminy (okna demo)", async () => {
    const r = await call(photosRoute.GET, { params: { id: "osm-way-636550083" } });
    expect(r.body.items[0]).toMatchObject({
      url: expect.stringMatching(/^https:\/\/(thumb|upload)\.wikimedia\.org\//),
      attribution: { author: "Anaraga", licence: "CC BY-SA 4.0", sourceUrl: expect.stringContaining("commons.wikimedia.org/wiki/File:") },
    });
    const a = await call(availability.GET, {
      query: { facilityId: "osm-way-636550083", from: warsawToUtc(day(1), "00:00").toISOString(), to: warsawToUtc(day(2), "00:00").toISOString() },
    });
    expect(a.status).toBe(200);
    expect(a.body.items.length).toBeGreaterThan(0);
    expect(a.body.items[0].priceGrosze).toBe(1500);
  });

  it("ponowny import zachowuje hidden i zdjęcia OWNER; usuwa zewnętrzne spoza fixture", async () => {
    const fid = "osm-way-190286737";
    const ext = await prisma.facilityPhoto.findFirstOrThrow({ where: { facilityId: fid, source: "WIKIMEDIA" }, orderBy: { position: "asc" } });
    await prisma.facilityPhoto.update({ where: { id: ext.id }, data: { hidden: true } });
    const owner = await prisma.facilityPhoto.create({
      data: { facilityId: fid, source: "OWNER", mime: "image/jpeg", width: 800, height: 600, alt: "Zarządca", bytes: new Uint8Array([0xff, 0xd8, 0xff]), sha256: "a".repeat(64), position: 0 },
    });
    const stale = await prisma.facilityPhoto.create({
      data: { facilityId: fid, source: "WIKIMEDIA", externalKey: "commons:usuniete", url: "https://upload.wikimedia.org/x.jpg", mime: "image/jpeg", width: 10, height: 10, alt: "x", position: 9 },
    });
    const s = await importReal(prisma, fx, { days: 21 });
    expect(s.photos.deleted).toBe(1);
    expect(s.photos.updated).toBe(0);
    expect((await prisma.facilityPhoto.findUniqueOrThrow({ where: { id: ext.id } })).hidden).toBe(true);
    expect(await prisma.facilityPhoto.findUnique({ where: { id: owner.id } })).not.toBeNull();
    expect(await prisma.facilityPhoto.findUnique({ where: { id: stale.id } })).toBeNull();
  });

  it("blokada: fixture kolidujący z pilotem → odmowa bez zapisu", async () => {
    const bad: RealFixture = { ...fx, facilities: [{ ...fx.facilities[0], id: "pool-01" }] };
    const before = await prisma.facility.count();
    await expect(importReal(prisma, bad)).rejects.toThrow(/PILOT/);
    const badSchool: RealFixture = { ...fx, schools: [{ ...fx.schools[0], id: "school-05" }], facilities: [], photos: [] };
    await expect(importReal(prisma, badSchool)).rejects.toThrow(/kolizja szkoły/);
    expect(await prisma.facility.count()).toBe(before);
  });
});
