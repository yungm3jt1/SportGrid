/**
 * Przegląd ekspozycji danych: publiczne endpointy i odpowiedzi ról nie mogą zawierać sekretów
 * ani identyfikatorów mieszkańców tam, gdzie rola ich nie potrzebuje.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetRateLimits } from "@/server/auth";
import { warsawToUtc } from "@/server/time";
import * as facilities from "@/app/api/v1/facilities/route";
import * as availability from "@/app/api/v1/availability/route";
import * as schools from "@/app/api/v1/schools/route";
import * as meta from "@/app/api/v1/meta/route";
import * as me from "@/app/api/v1/me/route";
import * as events from "@/app/api/v1/events/route";
import * as groups from "@/app/api/v1/groups/route";
import * as devices from "@/app/api/v1/devices/route";
import * as requests from "@/app/api/v1/optimizer/requests/route";
import * as demoAccounts from "@/app/api/v1/auth/demo-accounts/route";
import * as bookings from "@/app/api/v1/bookings/route";
import * as schedule from "@/app/api/v1/schedule/route";
import { call, day, seedTestDb, setClock } from "./helpers";

const FORBIDDEN_KEYS = /"(email|tokenHash|codeHash|codeCiphertext|idempotencyKey|requestedResult|password|token)"\s*:/;
const RESIDENT_ID = /"res-\d{3}"/;

beforeAll(async () => {
  await seedTestDb();
});
beforeEach(() => {
  resetRateLimits();
  setClock(day(0), "10:00");
});

describe("publiczne endpointy (bez logowania)", () => {
  it("katalog, dostępność, szkoły, meta: brak sekretów i ID mieszkańców", async () => {
    const range = { from: warsawToUtc(day(1), "00:00").toISOString(), to: warsawToUtc(day(3), "00:00").toISOString() };
    const bodies = [
      await call(facilities.GET),
      await call(availability.GET, { query: { facilityId: "hall-02", ...range } }),
      await call(schools.GET),
      await call(meta.GET),
    ];
    for (const r of bodies) {
      expect(r.status).toBe(200);
      const text = JSON.stringify(r.body);
      expect(text).not.toMatch(FORBIDDEN_KEYS);
      expect(text).not.toMatch(RESIDENT_ID);
    }
  });
  it("chronione endpointy bez sesji -> 401", async () => {
    for (const h of [me.GET, events.GET, groups.GET, devices.GET, bookings.GET, requests.GET]) {
      expect((await call(h)).status).toBe(401);
    }
  });
  it("lista kont demo nie zawiera maili", async () => {
    const r = await call(demoAccounts.GET);
    expect(JSON.stringify(r.body)).not.toMatch(FORBIDDEN_KEYS);
  });
});

describe("odpowiedzi ról — minimalny zakres danych osobowych (pseudonimów)", () => {
  it("/me nie zwraca maila", async () => {
    expect(JSON.stringify((await call(me.GET, { as: "res-001" })).body)).not.toMatch(FORBIDDEN_KEYS);
  });

  it("szkoła: zdarzenia i harmonogram bez ID mieszkańców", async () => {
    const ev = await call(events.GET, { as: "school-04-admin", query: { limit: 500 } });
    expect(ev.body.items.length).toBeGreaterThan(10);
    expect(JSON.stringify(ev.body)).not.toMatch(RESIDENT_ID);
    expect(ev.body.items.some((e: any) => e.actorId === "anonymized")).toBe(true);
    const sch = await call(schedule.GET, {
      as: "school-04-admin",
      query: { facilityId: "hall-02", from: warsawToUtc(day(-7), "00:00").toISOString(), to: warsawToUtc(day(7), "00:00").toISOString() },
    });
    expect(JSON.stringify(sch.body)).not.toMatch(RESIDENT_ID);
  });

  it("operator widzi pełne dane operacyjne (bez sekretów)", async () => {
    const ev = await call(events.GET, { as: "operator-01", query: { limit: 500 } });
    const text = JSON.stringify(ev.body);
    expect(text).toMatch(RESIDENT_ID);
    expect(text).not.toMatch(FORBIDDEN_KEYS);
    const dev = await call(devices.GET, { as: "operator-01" });
    expect(JSON.stringify(dev.body)).not.toMatch(FORBIDDEN_KEYS);
  });

  it("gmina: popyt i grupy bez ID mieszkańców", async () => {
    const r = await call(requests.GET, { as: "municipal-01" });
    expect(r.body.items.length).toBeGreaterThan(50);
    expect(JSON.stringify(r.body)).not.toMatch(RESIDENT_ID);
    const g = await call(groups.GET, { as: "municipal-01" });
    expect(g.body.items).toHaveLength(20);
    expect(JSON.stringify(g.body)).not.toMatch(RESIDENT_ID);
  });

  it("szkoła: grupy bez lidera; operator widzi lidera", async () => {
    expect(JSON.stringify((await call(groups.GET, { as: "school-03-admin" })).body)).not.toMatch(RESIDENT_ID);
    const op = await call(groups.GET, { as: "operator-01" });
    expect(op.body.items[0].leaderId).toMatch(/^res-/);
  });
});
