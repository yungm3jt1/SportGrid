/**
 * npm run db:export [-- --full] — eksport zbioru demo z bazy (najlepiej zaraz po seedzie: `npm run demo:reset`)
 * do JSON w kształtach kontraktu v1 (te same mappery co API — identyczne kształty jak odpowiedzi HTTP).
 *
 *   lib/contracts/fixtures/seed-export.json      — mocki frontendu i testy E2E (Agent 1).
 *       Domyślnie przycięty do okna kotwica ±14 dni (rezerwacje, bloki, zdarzenia); słowniki i popyt w całości.
 *       --full: wszystkie 90+14 dni (~3 MB, nie commitujemy).
 *   lib/contracts/fixtures/optimizer-input.json  — pełny OptimizerInput benchmarku (Agent 3:
 *       node packages/optimizer/scripts/benchmark.ts --input lib/contracts/fixtures/optimizer-input.json)
 *
 * Deterministyczny: mapowanie w chwili „zrzutu” seeda (kotwica 08:00 Europe/Warsaw), nie zegara ściennego.
 * Bez sekretów (kody biletów, tokeny, hashe nie są eksportowane). Dane SYNTETYCZNE.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { prisma } from "../server/db";
import { addDays, warsawToUtc } from "../server/time";
import { toBlock, toBooking, toDemand, toDevice, toEvent, toFacility, toGroup, toSchool, toUser } from "../server/mappers";
import { benchmark, buildBenchmarkInput, stableBenchmark } from "../server/services/optimizer";

async function main() {
  const full = process.argv.includes("--full");
  const info = await prisma.seedInfo.findUnique({ where: { id: 1 } });
  if (!info) throw new Error("Baza nie jest zaseedowana — uruchom najpierw `npm run db:seed`");
  const at = warsawToUtc(info.anchorDate, "08:00");
  const winFrom = full ? new Date(0) : warsawToUtc(addDays(info.anchorDate, -14), "00:00");
  const winTo = full ? new Date(8.64e15) : warsawToUtc(addDays(info.anchorDate, 14), "00:00");
  const inWindow = { startAt: { gte: winFrom, lt: winTo } };

  const [facilities, schools, groups, users, blocks, bookings, devices, events, demand] = await Promise.all([
    prisma.facility.findMany({ include: { resources: true, zones: true }, orderBy: { id: "asc" } }),
    prisma.school.findMany({ orderBy: { id: "asc" } }),
    prisma.sportsGroup.findMany({ orderBy: { id: "asc" } }),
    prisma.user.findMany({ orderBy: { id: "asc" } }),
    prisma.scheduleBlock.findMany({ where: inWindow, orderBy: [{ startAt: "asc" }, { id: "asc" }] }),
    prisma.booking.findMany({ where: inWindow, orderBy: [{ startAt: "asc" }, { id: "asc" }] }),
    prisma.device.findMany({ orderBy: { id: "asc" } }),
    prisma.event.findMany({ where: { timestamp: { gte: winFrom, lt: winTo } }, orderBy: [{ timestamp: "asc" }, { id: "asc" }] }),
    prisma.demandRequest.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
  ]);

  const exportData = {
    meta: {
      dataSource: "SYNTHETIC_DEMO",
      disclaimer:
        "Dane demonstracyjne, wygenerowane syntetycznie (stałe ziarno). Nie są to dane ani statystyki MOSiR Lublin ani żadnej szkoły.",
      seed: info.seed,
      anchorDate: info.anchorDate,
      snapshotAt: at.toISOString(),
      window: full ? "FULL" : { from: winFrom.toISOString(), to: winTo.toISOString() },
      demoAccounts: ["res-001", "res-002", "school-04-admin", "school-03-admin", "operator-01", "municipal-01"],
    },
    facilities: facilities.map(toFacility),
    schools: schools.map(toSchool),
    groups: groups.map(toGroup),
    users: users.map(toUser),
    scheduleBlocks: blocks.map(toBlock),
    bookings: bookings.map((b) => toBooking(b, { now: at })),
    devices: devices.map((d) => {
      const dto = toDevice(d, at);
      // lastSeenAt zależy od chwili zrzutu; w eksporcie stały
      return { ...dto, lastSeenAt: dto.lastSeenAt ? at.toISOString() : null };
    }),
    events: events.map(toEvent),
    demandRequests: demand.map(toDemand),
  };

  const dir = path.resolve(process.cwd(), "lib/contracts/fixtures");
  mkdirSync(dir, { recursive: true });
  const exportName = full ? "seed-export.full.json" : "seed-export.json";
  writeFileSync(path.join(dir, exportName), JSON.stringify(exportData, null, 1) + "\n");

  const { built, from, to } = await buildBenchmarkInput({});
  writeFileSync(
    path.join(dir, "optimizer-input.json"),
    JSON.stringify(
      { dataSource: "SYNTHETIC_DEMO", seed: info.seed, anchorDate: info.anchorDate, from: from.toISOString(), to: to.toISOString(), input: built.input },
      null,
      1,
    ) + "\n",
  );

  // Zamrożony wynik benchmarku (bez czasów wykonania) — API, UI i skrypt Agenta 3 muszą dać to samo
  const bench = stableBenchmark(await benchmark({}));
  writeFileSync(path.join(dir, "benchmark-snapshot.json"), JSON.stringify(bench, null, 1) + "\n");

  console.log(`Eksport OK (dane SYNTETYCZNE, seed=${info.seed}, kotwica=${info.anchorDate}${full ? ", PEŁNY" : ", okno ±14 dni"})`);
  console.log(`  ${exportName}: ${exportData.bookings.length} rezerwacji, ${exportData.scheduleBlocks.length} bloków, ${exportData.events.length} zdarzeń, ${exportData.demandRequests.length} żądań`);
  console.log(`  benchmark-snapshot.json: optymalizator ${bench.validated.optimizer.assignedRequests} vs FIFO ${bench.validated.fifo.assignedRequests} (Δ ${bench.validated.delta.assignedRequests} żądań, Δ ${bench.validated.delta.assignedPersonMinutes} osobo-min); OPEN ${bench.definition.openRequests}, UNFULFILLED ${bench.definition.unfulfilledRequests}`);
  console.log(`  optimizer-input.json: ${built.input.requests.length} żądań, ${built.input.slots.length} slotów, ${built.input.resources.length} zasobów`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
