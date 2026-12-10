/**
 * Harmonogram (kolizje, pierwszeństwo szkoły, 409), zakres ról (tenant scope), zdarzenia, raport, meta.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { resetRateLimits } from "@/server/auth";
import { warsawToUtc } from "@/server/time";
import * as hold from "@/app/api/v1/bookings/hold/route";
import * as pay from "@/app/api/v1/bookings/[id]/pay/route";
import * as schedule from "@/app/api/v1/schedule/route";
import * as blocks from "@/app/api/v1/schedule/blocks/route";
import * as events from "@/app/api/v1/events/route";
import * as me from "@/app/api/v1/me/route";
import * as meta from "@/app/api/v1/meta/route";
import * as schools from "@/app/api/v1/schools/route";
import * as groups from "@/app/api/v1/groups/route";
import * as summary from "@/app/api/v1/reports/summary/route";
import * as devices from "@/app/api/v1/devices/route";
import * as demoLogin from "@/app/api/v1/auth/demo-login/route";
import { ANCHOR, call, day, freeSlot, seedTestDb, setClock } from "./helpers";

beforeAll(async () => {
  await seedTestDb();
});
beforeEach(() => {
  resetRateLimits();
  setClock(day(0), "10:00");
});

describe("auth i role", () => {
  it("/me zwraca rolę z bazy; brak sesji 401", async () => {
    expect((await call(me.GET)).status).toBe(401);
    const r = await call(me.GET, { as: "school-04-admin" });
    expect(r.body).toMatchObject({ id: "school-04-admin", role: "SCHOOL", schoolId: "school-04" });
  });
  it("demo-login ignoruje rolę z body", async () => {
    const r = await call(demoLogin.POST, { body: { userId: "res-005", role: "OPERATOR" } });
    expect(r.status).toBe(200);
    expect(r.body.user.role).toBe("RESIDENT");
    expect(r.headers.get("set-cookie")).toMatch(/sg_session=.*HttpOnly/);
  });
  it("cookie sesji działa tak samo jak Bearer", async () => {
    const login = await call(demoLogin.POST, { body: { userId: "operator-01" } });
    const cookie = `sg_session=${encodeURIComponent(login.body.token)}`;
    const r = await call(me.GET, { headers: { cookie } });
    expect(r.body.role).toBe("OPERATOR");
  });
});

describe("harmonogram i kolizje", () => {
  it("szkoła widzi tylko swój obiekt; inna szkoła 403; mieszkaniec 403", async () => {
    const q = { facilityId: "hall-02", from: warsawToUtc(day(1), "00:00").toISOString(), to: warsawToUtc(day(2), "00:00").toISOString() };
    const own = await call(schedule.GET, { as: "school-04-admin", query: q });
    expect(own.status).toBe(200);
    expect(own.body.blocks.some((b: any) => b.type === "OPERATOR")).toBe(true);
    expect(own.body.bookings.every((b: any) => b.userId === "anonymized")).toBe(true);
    expect((await call(schedule.GET, { as: "school-01-admin", query: q })).status).toBe(403);
    expect((await call(schedule.GET, { as: "res-001", query: q })).status).toBe(403);
    const op = await call(schedule.GET, { as: "operator-01", query: q });
    expect(op.body.bookings.some((b: any) => b.userId !== "anonymized")).toBe(true);
  });

  it("blok szkoły kolidujący z potwierdzoną rezerwacją -> 409 z listą ID; rezerwacja nietknięta", async () => {
    const slot = await freeSlot("hall-02", day(7), "18:00", 6, "hall-02-main");
    const h = await call(hold.POST, { as: "res-050", body: { resourceId: slot.resourceId, startAt: slot.startAt, endAt: slot.endAt, partySize: 6 } });
    await call(pay.POST, { as: "res-050", params: { id: h.body.booking.id }, body: { mockPaymentResult: "SUCCESS", requestId: "pay-schedule-conf" } });
    const r = await call(blocks.POST, {
      as: "school-04-admin",
      body: { resourceId: "hall-02-main", startAt: slot.startAt, endAt: slot.endAt, type: "SCHOOL", reason: "Apel szkolny" },
    });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("SCHEDULE_CONFLICT");
    expect(r.body.error.details.conflictingBookingIds).toContain(h.body.booking.id);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: h.body.booking.id } })).status).toBe("CONFIRMED");
  });

  it("blok szkoły w wolnym terminie: 201, zdarzenie, slot znika z dostępności (pierwszeństwo szkoły)", async () => {
    const slot = await freeSlot("hall-02", day(8), "17:00", 1, "hall-02-main");
    const r = await call(blocks.POST, {
      as: "school-04-admin",
      body: { resourceId: "hall-02-main", startAt: slot.startAt, endAt: slot.endAt, type: "SCHOOL", reason: "Próba przedstawienia" },
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ type: "SCHOOL", reason: "Próba przedstawienia" });
    const nextFree = await freeSlot("hall-02", day(8), "17:00", 1, "hall-02-main");
    expect(nextFree.startAt).not.toBe(slot.startAt);
    // hold w zablokowanym terminie -> 409
    const h = await call(hold.POST, { as: "res-051", body: { resourceId: slot.resourceId, startAt: slot.startAt, endAt: slot.endAt, partySize: 4 } });
    expect(h.status).toBe(409);
  });

  it("szkoła A nie modyfikuje szkoły B; szkoła nie tworzy okien MOSiR; mieszkaniec 403", async () => {
    const body = { resourceId: "hall-02-main", startAt: warsawToUtc(day(9), "08:00").toISOString(), endAt: warsawToUtc(day(9), "09:00").toISOString(), type: "SCHOOL", reason: "x" };
    expect((await call(blocks.POST, { as: "school-01-admin", body })).status).toBe(403);
    expect((await call(blocks.POST, { as: "school-04-admin", body: { ...body, type: "OPERATOR" } })).status).toBe(403);
    expect((await call(blocks.POST, { as: "res-001", body })).status).toBe(403);
    expect((await call(blocks.POST, { as: "operator-01", body: { ...body, type: "MAINTENANCE", reason: "Przegląd" } })).status).toBe(201);
  });
});

describe("zdarzenia, urządzenia, raport — zakres ról", () => {
  it("operator widzi wszystkie zdarzenia, szkoła tylko swoje, mieszkaniec 403; brak sekretów", async () => {
    const op = await call(events.GET, { as: "operator-01", query: { limit: 200 } });
    expect(op.status).toBe(200);
    expect(new Set(op.body.items.map((e: any) => e.facilityId)).size).toBeGreaterThan(1);
    const sch = await call(events.GET, { as: "school-05-admin", query: { limit: 200 } });
    expect(sch.body.items.every((e: any) => e.facilityId === "pool-01")).toBe(true);
    expect((await call(events.GET, { as: "res-001" })).status).toBe(403);
    expect(JSON.stringify(op.body)).not.toMatch(/codeHash|codeCiphertext|tokenHash/);
  });

  it("urządzenia: operator wszystkie z online/offline; szkoła tylko swoje; gmina 403", async () => {
    const op = await call(devices.GET, { as: "operator-01" });
    expect(op.body.items).toHaveLength(8);
    const pool = op.body.items.find((d: any) => d.id === "dev-pool-01-turnstile");
    expect(pool.online).toBe(false);
    expect(op.body.items.find((d: any) => d.id === "dev-hall-02-entrance")).toMatchObject({ online: true, batteryPercent: 14 });
    const sch = await call(devices.GET, { as: "school-03-admin" });
    expect(sch.body.items.every((d: any) => d.facilityId === "hall-01")).toBe(true);
    expect((await call(devices.GET, { as: "municipal-01" })).status).toBe(403);
  });

  it("raport zbiorczy 90 dni: SQL, spójne sumy; gmina ma odczyt; szkoła tylko swoje", async () => {
    const q = { from: warsawToUtc("2026-09-15", "00:00").toISOString(), to: warsawToUtc(ANCHOR, "00:00").toISOString() };
    const r = await call(summary.GET, { as: "municipal-01", query: q });
    expect(r.status).toBe(200);
    expect(r.body.dataSource).toBe("SYNTHETIC_DEMO");
    const t = r.body.totals;
    expect(t.bookings).toBeGreaterThan(1000);
    expect(t.utilization).toBeGreaterThan(0);
    expect(t.utilization).toBeLessThanOrEqual(1);
    expect(t.bookings).toBe(r.body.byFacilityDay.reduce((s: number, x: any) => s + x.bookings, 0));
    const dbCount = await prisma.booking.count({ where: { startAt: { gte: new Date(q.from), lt: new Date(q.to) } } });
    expect(t.bookings).toBe(dbCount);
    const sch = await call(summary.GET, { as: "school-05-admin", query: q });
    expect(sch.body.byFacilityDay.every((x: any) => x.facilityId === "pool-01")).toBe(true);
    expect((await call(summary.GET, { as: "res-001", query: q })).status).toBe(403);
  });

  it("meta, szkoły, grupy: dane oznaczone jako syntetyczne", async () => {
    const m = await call(meta.GET);
    expect(m.body).toMatchObject({ dataSource: "SYNTHETIC_DEMO", anchorDate: ANCHOR, seed: 20261211 });
    const s = await call(schools.GET);
    expect(s.body.items).toHaveLength(5);
    expect(s.body.items.every((x: any) => /fikcyjn/.test(x.name))).toBe(true);
    const gOp = await call(groups.GET, { as: "operator-01" });
    expect(gOp.body.items).toHaveLength(20);
    const gRes = await call(groups.GET, { as: "res-002" });
    expect(gRes.body.items.map((g: any) => g.id)).toEqual(["grp-01"]);
  });
});
