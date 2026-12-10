/**
 * Spójność benchmarku (v0.3): API = commitowane fixtures = samodzielny skrypt Agenta 3, dla tego samego
 * zamrożonego zbioru (seed 20261211, kotwica 2026-12-11, zegar = chwila zrzutu).
 * Jeśli ktoś zmieni generator/algorytm bez `npm run demo:reset` (regeneracja fixtures) — ten test to wykryje.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { resetRateLimits } from "@/server/auth";
import { warsawToUtc } from "@/server/time";
import { buildBenchmarkInput, stableBenchmark } from "@/server/services/optimizer";
import { runBenchmark } from "@sportgrid/optimizer/benchmark";
import * as benchmarkRoute from "@/app/api/v1/optimizer/benchmark/route";
import * as hold from "@/app/api/v1/bookings/hold/route";
import * as pay from "@/app/api/v1/bookings/[id]/pay/route";
import * as cancel from "@/app/api/v1/bookings/[id]/cancel/route";
import * as facilityAdmin from "@/app/api/v1/admin/facilities/[id]/route";
import { call, freeSlot, seedTestDb, setClock } from "./helpers";

const DEMO_ANCHOR = "2026-12-11";
const fixture = (name: string) => JSON.parse(readFileSync(path.resolve(__dirname, "../lib/contracts/fixtures", name), "utf8"));

async function apiBenchmark() {
  resetRateLimits();
  const r = await call(benchmarkRoute.GET, { as: "operator-01" });
  expect(r.status).toBe(200);
  return r.body;
}

let first: ReturnType<typeof stableBenchmark>;

beforeAll(async () => {
  await seedTestDb(DEMO_ANCHOR);
  first = stableBenchmark(await apiBenchmark());
});

describe("zamrożona definicja benchmarku", () => {
  it("API = commitowany benchmark-snapshot.json (fixtures zsynchronizowane z generatorem i algorytmem)", () => {
    expect(first).toEqual(fixture("benchmark-snapshot.json"));
  });

  it("wejście z bazy = commitowany optimizer-input.json", async () => {
    const { built } = await buildBenchmarkInput({});
    expect(JSON.parse(JSON.stringify(built.input))).toEqual(fixture("optimizer-input.json").input);
  });

  it("samodzielny runBenchmark (skrypt Agenta 3) na fixture daje te same liczby co API", () => {
    const rep = runBenchmark(fixture("optimizer-input.json").input, "fixture");
    for (const side of ["optimizer", "fifo"] as const) {
      expect(rep[side].assignedRequests).toBe(first.report[side].assignedRequests);
      expect(rep[side].assignedPersonMinutes).toBe(first.report[side].assignedPersonMinutes);
      expect(rep[side].servedPersons).toBe(first.report[side].servedPersons);
    }
  });

  it("metryki validated = raport algorytmu (0 odrzuceń, jedna definicja osobo-minut i uczestników)", () => {
    for (const side of ["optimizer", "fifo"] as const) {
      const v = first.validated[side];
      expect(v.alignment.rawAssigned - v.alignment.bookableAssigned).toBe(0);
      expect(v.assignedRequests).toBe(first.report[side].assignedRequests);
      expect(v.assignedPersonMinutes).toBe(first.report[side].assignedPersonMinutes);
      expect(v.servedPersons).toBe(first.report[side].servedPersons);
    }
    expect(first.validated.delta.assignedPersonMinutes).toBe(first.report.delta.assignedPersonMinutes);
    expect(first.definition.openRequests + first.definition.unfulfilledRequests).toBe(first.params.totalRequests);
  });

  it("niezależny od zegara serwera", async () => {
    setClock("2026-12-15", "18:25");
    expect(stableBenchmark(await apiBenchmark())).toEqual(first);
    setClock("2026-12-10", "13:00"); // zegar PRZED chwilą zrzutu
    expect(stableBenchmark(await apiBenchmark())).toEqual(first);
  });

  it("niezależny od zmian po chwili zrzutu (nowa rezerwacja w demo, anulowanie rezerwacji z seeda)", async () => {
    setClock(DEMO_ANCHOR, "10:00");
    const slot = await freeSlot("hall-02", "2026-12-14", "15:00", 6, "hall-02-main");
    const h = await call(hold.POST, { as: "res-030", body: { resourceId: slot.resourceId, startAt: slot.startAt, endAt: slot.endAt, partySize: 6 } });
    expect(h.status).toBe(201);
    await call(pay.POST, { as: "res-030", params: { id: h.body.booking.id }, body: { mockPaymentResult: "SUCCESS", requestId: "bench-consistency-1" } });
    const seeded = await prisma.booking.findFirstOrThrow({
      where: { status: "CONFIRMED", startAt: { gt: warsawToUtc("2026-12-12", "00:00") }, createdAt: { lt: warsawToUtc(DEMO_ANCHOR, "08:00") } },
      orderBy: { id: "asc" },
    });
    const c = await call(cancel.POST, { as: "operator-01", params: { id: seeded.id }, body: { reason: "test spójności" } });
    expect(c.status).toBe(200);
    expect(stableBenchmark(await apiBenchmark())).toEqual(first);
  });

  it("niezależny od zmiany statusu obiektu po chwili zrzutu (status zamrożony)", async () => {
    setClock(DEMO_ANCHOR, "10:00");
    // sala SP 104 w serwis, Orlik SP 102 (w serwisie w chwili zrzutu) z powrotem aktywny
    expect((await call(facilityAdmin.PATCH, { as: "operator-01", method: "PATCH", params: { id: "hall-02" }, body: { status: "MAINTENANCE", statusReason: "test" } })).status).toBe(200);
    expect((await call(facilityAdmin.PATCH, { as: "operator-01", method: "PATCH", params: { id: "pitch-02" }, body: { status: "ACTIVE" } })).status).toBe(200);
    expect(stableBenchmark(await apiBenchmark())).toEqual(first);
  });
});
