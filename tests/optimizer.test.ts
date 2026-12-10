/**
 * Adapter optymalizatora: wejście z bazy, rekomendacje wyrównane do slotów (każdą da się zarezerwować),
 * read-only (brak zapisu), benchmark vs FIFO na zbiorze seeda, uprawnienia.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { resetRateLimits } from "@/server/auth";
import { warsawToUtc } from "@/server/time";
import * as recommend from "@/app/api/v1/optimizer/recommend/route";
import * as requests from "@/app/api/v1/optimizer/requests/route";
import * as benchmark from "@/app/api/v1/optimizer/benchmark/route";
import * as hold from "@/app/api/v1/bookings/hold/route";
import { call, day, seedTestDb, setClock } from "./helpers";

beforeAll(async () => {
  await seedTestDb();
});
beforeEach(() => {
  resetRateLimits();
  setClock(day(0), "10:00");
});

const range = () => ({ from: warsawToUtc(day(1), "00:00").toISOString(), to: warsawToUtc(day(14), "00:00").toISOString() });

describe("GET /optimizer/requests", () => {
  it("operator/gmina widzą popyt z seeda; mieszkaniec 403", async () => {
    const r = await call(requests.GET, { as: "operator-01", query: { status: "OPEN" } });
    expect(r.status).toBe(200);
    expect(r.body.items.length).toBe(await prisma.demandRequest.count({ where: { status: "OPEN" } }));
    expect(r.body.items.length).toBeGreaterThan(40);
    expect(r.body.items.every((x: any) => x.status === "OPEN")).toBe(true);
    expect((await call(requests.GET, { as: "municipal-01", query: { status: "UNFULFILLED" } })).body.items.length).toBeGreaterThan(50);
    expect((await call(requests.GET, { as: "res-001" })).status).toBe(403);
  });
});

describe("POST /optimizer/recommend", () => {
  it("tylko operator", async () => {
    expect((await call(recommend.POST, { as: "res-001", body: { requests: [], ...range() } })).status).toBe(403);
    expect((await call(recommend.POST, { as: "municipal-01", body: { requests: [], ...range() } })).status).toBe(403);
  });

  it("rekomendacje na otwartym popycie: metryki spójne, każdy przydział = slot z /availability i daje się zarezerwować", async () => {
    const open = (await call(requests.GET, { as: "operator-01", query: { status: "OPEN" } })).body.items;
    const before = await prisma.booking.count();
    const r = await call(recommend.POST, { as: "operator-01", body: { requests: open, ...range() } });
    expect(r.status).toBe(200);
    const { assignments, unassigned, metrics, alignment } = r.body;
    expect(metrics.totalRequests).toBe(open.length);
    expect(assignments.length + new Set(unassigned.map((u: any) => u.requestId)).size).toBe(open.length);
    expect(metrics.assignedRequests).toBe(assignments.length);
    expect(typeof metrics.baselineAssignedRequests).toBe("number");
    expect(alignment.bookableAssigned).toBe(assignments.length);
    expect(assignments.length).toBeGreaterThan(0);
    // read-only: nic nie zapisano
    expect(await prisma.booking.count()).toBe(before);
    // najwyżej jeden przydział na żądanie
    expect(new Set(assignments.map((a: any) => a.requestId)).size).toBe(assignments.length);

    // Zatwierdzenie przez zwykły hold: każda rekomendacja przechodzi pełną kontrolę serwera
    const byId = new Map(open.map((x: any) => [x.id, x]));
    for (const a of assignments.slice(0, 8)) {
      const req: any = byId.get(a.requestId);
      const asUser = req.userId; // zgłaszający zatwierdza rekomendację zwykłym hold
      const h = await call(hold.POST, {
        as: asUser,
        body: { resourceId: a.resourceId, startAt: a.startAt, endAt: a.endAt, partySize: a.partySize, ...(req.groupId ? { groupId: req.groupId } : {}) },
      });
      expect(h.status, `${a.requestId} -> ${JSON.stringify(h.body)}`).toBe(201);
    }
  });

  it("walidacja: zduplikowane ID, zły zakres, za dużo żądań", async () => {
    const reqBase = {
      id: "x-1",
      requestedSport: "VOLLEYBALL",
      earliestStart: warsawToUtc(day(2), "18:00").toISOString(),
      latestEnd: warsawToUtc(day(2), "20:00").toISOString(),
      durationMinutes: 60,
      partySize: 8,
      preferredFacilityIds: ["hall-02"],
      flexibilityMinutes: 0,
      createdAt: warsawToUtc(day(0), "09:00").toISOString(),
    };
    expect((await call(recommend.POST, { as: "operator-01", body: { requests: [reqBase, reqBase], ...range() } })).status).toBe(422);
    expect((await call(recommend.POST, { as: "operator-01", body: { requests: [reqBase], from: range().to, to: range().from } })).status).toBe(422);
    const many = Array.from({ length: 501 }, (_, i) => ({ ...reqBase, id: `x-${i}` }));
    expect((await call(recommend.POST, { as: "operator-01", body: { requests: many, ...range() } })).status).toBe(422);
  });

  it("żądanie niemożliwe (za duża grupa) trafia do unassigned z powodem", async () => {
    const r = await call(recommend.POST, {
      as: "operator-01",
      body: {
        ...range(),
        requests: [
          {
            id: "too-big",
            requestedSport: "FOOTBALL",
            earliestStart: warsawToUtc(day(2), "17:00").toISOString(),
            latestEnd: warsawToUtc(day(2), "21:00").toISOString(),
            durationMinutes: 60,
            partySize: 40,
            preferredFacilityIds: ["pitch-01"],
            flexibilityMinutes: 0,
            createdAt: warsawToUtc(day(0), "09:00").toISOString(),
          },
        ],
      },
    });
    expect(r.status).toBe(200);
    expect(r.body.assignments).toEqual([]);
    expect(r.body.unassigned).toEqual([expect.objectContaining({ requestId: "too-big", reason: "CAPACITY" })]);
  });
});

describe("GET /optimizer/benchmark — algorytm vs FIFO na zbiorze seeda", () => {
  it("liczone na żywo, identyczne wejście, parametry i etykieta danych syntetycznych", async () => {
    expect((await call(benchmark.GET, { as: "res-001" })).status).toBe(403);
    const r = await call(benchmark.GET, { as: "operator-01" });
    expect(r.status).toBe(200);
    const { params, report } = r.body;
    expect(r.body.dataSource).toBe("SYNTHETIC_DEMO");
    expect(params.seed).toBe(20261211);
    expect(params.totalRequests).toBe(await prisma.demandRequest.count({ where: { status: { in: ["OPEN", "UNFULFILLED"] } } }));
    expect(params.totalSlots).toBeGreaterThan(500);
    expect(report.optimizer.totalRequests).toBe(params.totalRequests);
    expect(report.fifo.totalRequests).toBe(params.totalRequests);
    expect(report.delta.assignedRequests).toBe(report.optimizer.assignedRequests - report.fifo.assignedRequests);
    // optymalizator nie może być gorszy niż FIFO w głównym celu
    expect(report.optimizer.assignedRequests).toBeGreaterThanOrEqual(report.fifo.assignedRequests);
    expect(report.label).toMatch(/SYNTETYCZNE/);
  });
});
