/**
 * npm run db:export — eksport zbioru demo z bazy (po `npm run db:seed`) do JSON w kształtach kontraktu v1.
 *   lib/contracts/fixtures/seed-export.json      — dla mocków frontendu i testów E2E (Agent 1)
 *   lib/contracts/fixtures/optimizer-input.json  — OptimizerInput dla benchmarku (Agent 3:
 *                                                   node packages/optimizer/scripts/benchmark.ts --input ...)
 * Bez sekretów (kody biletów, tokeny, hashe). Dane SYNTETYCZNE.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { prisma } from "../server/db";
import { now } from "../server/clock";
import { toBlock, toBooking, toDemand, toDevice, toEvent, toFacility, toGroup, toSchool, toUser } from "../server/mappers";
import { dataSourceInfo } from "../server/services/catalog";
import { buildBenchmarkInput } from "../server/services/optimizer";

async function main() {
  const at = now();
  const meta = await dataSourceInfo(at);
  if (!meta.anchorDate) throw new Error("Baza nie jest zaseedowana — uruchom najpierw `npm run db:seed`");

  const [facilities, schools, groups, users, blocks, bookings, devices, events, demand] = await Promise.all([
    prisma.facility.findMany({ include: { resources: true, zones: true }, orderBy: { id: "asc" } }),
    prisma.school.findMany({ orderBy: { id: "asc" } }),
    prisma.sportsGroup.findMany({ orderBy: { id: "asc" } }),
    prisma.user.findMany({ orderBy: { id: "asc" } }),
    prisma.scheduleBlock.findMany({ orderBy: [{ startAt: "asc" }, { id: "asc" }] }),
    prisma.booking.findMany({ orderBy: [{ startAt: "asc" }, { id: "asc" }] }),
    prisma.device.findMany({ orderBy: { id: "asc" } }),
    prisma.event.findMany({ orderBy: [{ timestamp: "asc" }, { id: "asc" }] }),
    prisma.demandRequest.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
  ]);

  const exportData = {
    meta,
    facilities: facilities.map(toFacility),
    schools: schools.map(toSchool),
    groups: groups.map(toGroup),
    users: users.map(toUser),
    scheduleBlocks: blocks.map(toBlock),
    bookings: bookings.map((b) => toBooking(b, { now: at })),
    devices: devices.map((d) => toDevice(d, at)),
    events: events.map(toEvent),
    demandRequests: demand.map(toDemand),
  };

  const dir = path.resolve(process.cwd(), "lib/contracts/fixtures");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "seed-export.json"), JSON.stringify(exportData) + "\n");

  const { built, from, to } = await buildBenchmarkInput({}, at);
  writeFileSync(
    path.join(dir, "optimizer-input.json"),
    JSON.stringify({ dataSource: "SYNTHETIC_DEMO", seed: meta.seed, anchorDate: meta.anchorDate, from: from.toISOString(), to: to.toISOString(), input: built.input }, null, 1) + "\n",
  );

  console.log(`Eksport OK (dane SYNTETYCZNE, seed=${meta.seed}, kotwica=${meta.anchorDate})`);
  console.log(`  seed-export.json: ${exportData.bookings.length} rezerwacji, ${exportData.events.length} zdarzeń, ${exportData.demandRequests.length} żądań`);
  console.log(`  optimizer-input.json: ${built.input.requests.length} żądań, ${built.input.slots.length} slotów, ${built.input.resources.length} zasobów`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
