/**
 * npm run demo:info — ściągawka do demo: konta, rezerwacje konta demo, sugerowany DEMO_CLOCK_START,
 * urządzenia i gdzie są tokeny. Nie wypisuje sekretów.
 */
import { existsSync } from "node:fs";
import { prisma } from "../server/db";
import { warsawDate, warsawTime } from "../server/time";

async function main() {
  const info = await prisma.seedInfo.findUnique({ where: { id: 1 } });
  if (!info) throw new Error("Baza nie jest zaseedowana — `npm run db:seed`");
  console.log(`\nSPORTGRID demo — dane SYNTETYCZNE (seed=${info.seed}, kotwica=${info.anchorDate})\n`);

  console.log("Konta demo (POST /api/v1/auth/demo-login {userId}):");
  for (const id of ["res-001", "res-002", "school-04-admin", "school-03-admin", "operator-01", "municipal-01"]) {
    const u = await prisma.user.findUnique({ where: { id } });
    if (u) console.log(`  ${u.id.padEnd(16)} ${u.role.padEnd(10)} ${u.displayName}`);
  }

  const upcoming = await prisma.booking.findMany({
    where: { userId: "res-001", status: { in: ["CONFIRMED", "CANCELLED"] }, startAt: { gte: new Date(`${info.anchorDate}T00:00:00Z`) } },
    include: { resource: true },
    orderBy: { startAt: "asc" },
  });
  console.log("\nRezerwacje konta demo res-001:");
  for (const b of upcoming) {
    console.log(`  ${b.id.padEnd(40)} ${b.resource.facilityId.padEnd(8)} ${warsawDate(b.startAt)} ${warsawTime(b.startAt)}–${warsawTime(b.endAt)} ${b.status}${b.cancelReason ? ` (${b.cancelReason})` : ""}`);
  }
  const hall = upcoming.find((b) => b.resourceId === "hall-02-main" && b.status === "CONFIRMED");
  if (hall) {
    const start = new Date(hall.startAt.getTime() - 5 * 60_000);
    console.log(`\nScenariusz B (otwarcie, wirtualny zamek sali SP 104): ustaw w .env i zrestartuj serwer:`);
    console.log(`  DEMO_CLOCK_START="${start.toISOString()}"   # = ${warsawDate(start)} ${warsawTime(start)} Europe/Warsaw`);
  }
  const pool = upcoming.find((b) => b.resourceId === "pool-01-session" && b.status === "CONFIRMED");
  if (pool) {
    const start = new Date(pool.startAt.getTime() - 5 * 60_000);
    console.log(`Scenariusz D (awaria kołowrotu basenu, plan B):`);
    console.log(`  DEMO_CLOCK_START="${start.toISOString()}"   # = ${warsawDate(start)} ${warsawTime(start)}`);
  }

  console.log("\nUrządzenia:");
  for (const d of await prisma.device.findMany({ orderBy: { id: "asc" } })) {
    console.log(`  ${d.id.padEnd(24)} ${d.kind.padEnd(10)} ${d.adapter.padEnd(9)} ${d.simulatedFault ? `AWARIA:${d.simulatedFault}` : ""}`);
  }
  console.log(`\nTokeny urządzeń HTTP_POLL: ${existsSync(".secrets/device-tokens.json") ? ".secrets/device-tokens.json" : "(brak — uruchom db:seed)"} (nie commitować)\n`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
