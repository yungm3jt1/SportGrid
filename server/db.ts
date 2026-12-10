import { PrismaClient, Prisma } from "@prisma/client";
import { err } from "./errors";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.PRISMA_LOG === "query" ? ["query", "warn", "error"] : ["warn", "error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export type Tx = Prisma.TransactionClient;

/**
 * Transakcja z blokadą wiersza zasobu (SELECT ... FOR UPDATE).
 * WSZYSTKIE ścieżki zapisu rezerwacji i harmonogramu dla danego zasobu przechodzą tędy,
 * więc są serializowane per zasób — brak double booking przy równoczesnych żądaniach.
 */
export async function withResourceLock<T>(resourceId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Resource" WHERE id = ${resourceId} FOR UPDATE`;
      if (rows.length === 0) throw err.notFound("Zasób");
      return fn(tx);
    },
    { timeout: 15_000, maxWait: 10_000 },
  );
}

/** Blokada wiersza rezerwacji (płatność, anulowanie) */
export async function lockBooking(tx: Tx, bookingId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId} FOR UPDATE`;
}
