/** Zapis zbioru demo do PostgreSQL. Sekrety (kody biletów, tokeny urządzeń) generowane CSPRNG tutaj. */
import type { PrismaClient } from "@prisma/client";
import { encryptCode, hmacCode, newTicketCode, newToken, sha256Hex } from "../crypto";
import type { Dataset } from "./generate";

const TABLES = [
  "CountEvent",
  "Event",
  "AccessCommand",
  "AccessGrant",
  "Payment",
  "Booking",
  "DemandRequest",
  "ScheduleBlock",
  "Device",
  "Resource",
  "Zone",
  "Facility",
  "Session",
  "SportsGroup",
  "User",
  "School",
  "SeedInfo",
];

export async function truncateAll(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${TABLES.map((t) => `"${t}"`).join(", ")} CASCADE`);
}

async function chunked<T>(rows: T[], size: number, fn: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size));
}

export function deviceTokenEnvName(deviceId: string): string {
  return `DEVICE_TOKEN_${deviceId.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`;
}

/**
 * @returns tokeny urządzeń HTTP_POLL (do zapisania poza repo); nigdy nie logować w produkcji.
 */
export async function writeDataset(
  prisma: PrismaClient,
  ds: Dataset,
  opts: { deviceTokens?: Record<string, string> } = {},
): Promise<Record<string, string>> {
  await truncateAll(prisma);
  await prisma.school.createMany({ data: ds.schools });
  await prisma.user.createMany({ data: ds.users });
  await prisma.sportsGroup.createMany({ data: ds.groups });
  for (const [groupId, members] of Object.entries(ds.groupMembers)) {
    await prisma.user.updateMany({ where: { id: { in: members } }, data: { groupId } });
  }
  await prisma.facility.createMany({ data: ds.facilities });
  await prisma.zone.createMany({ data: ds.zones });
  await prisma.resource.createMany({ data: ds.resources });

  // SEED_HTTP_POLL_DEVICES="dev-hall-02-entrance,..." — przełącza wybrane urządzenia z mocka VIRTUAL
  // na HTTP_POLL (symulator Agenta 3 / ESP32 z własnym tokenem). Domyślnie: tylko te z katalogu.
  const httpPoll = new Set(
    (process.env.SEED_HTTP_POLL_DEVICES ?? "").split(",").map((s) => s.trim()).filter(Boolean),
  );
  const tokens: Record<string, string> = {};
  const devices = ds.devices.map((d0) => {
    const d = httpPoll.has(d0.id)
      ? { ...d0, adapter: "HTTP_POLL" as const, simulatedFault: null, lastSeenAt: null }
      : d0;
    if (d.adapter !== "HTTP_POLL") return { ...d, tokenHash: null };
    const token = opts.deviceTokens?.[d.id] ?? process.env[deviceTokenEnvName(d.id)] ?? newToken();
    tokens[d.id] = token;
    return { ...d, tokenHash: sha256Hex(token) };
  });
  await prisma.device.createMany({ data: devices });

  await chunked(ds.blocks, 2000, (c) => prisma.scheduleBlock.createMany({ data: c }));
  await chunked(ds.bookings, 2000, (c) => prisma.booking.createMany({ data: c }));
  await chunked(ds.payments, 2000, (c) => prisma.payment.createMany({ data: c }));
  await chunked(
    ds.grants.map((g) => {
      const code = newTicketCode();
      return { ...g, codeHash: hmacCode(code), codeCiphertext: encryptCode(code) };
    }),
    1000,
    (c) => prisma.accessGrant.createMany({ data: c }),
  );
  await chunked(ds.commands, 2000, (c) => prisma.accessCommand.createMany({ data: c }));
  await chunked(ds.events, 2000, (c) => prisma.event.createMany({ data: c }));
  await chunked(ds.demandRequests, 2000, (c) => prisma.demandRequest.createMany({ data: c }));
  await chunked(ds.countEvents, 2000, (c) => prisma.countEvent.createMany({ data: c }));
  await prisma.seedInfo.create({
    data: {
      id: 1,
      seed: ds.meta.seed,
      anchorDate: ds.meta.anchorDate,
      generatedAt: new Date(),
      // status obiektów w chwili zrzutu — benchmark zamraża go (późniejszy PATCH status nie zmienia wyniku)
      summary: { ...ds.meta.summary, facilityStatusAtSnapshot: Object.fromEntries(ds.facilities.map((f) => [f.id, f.status ?? "ACTIVE"])) },
    },
  });
  return tokens;
}
