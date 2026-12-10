import type { User } from "@prisma/client";
import type * as C from "@/lib/contracts/domain";
import { prisma, withResourceLock } from "../db";
import { AppError, err } from "../errors";
import { addMinutes } from "../time";
import { toBlock, toBooking } from "../mappers";
import { activeBookingWhere, assertRange } from "./availability";
import { logEvent } from "./events";

/** Zakres dyrektora: tylko obiekty własnej szkoły. Operator: wszystkie. Inni: brak. */
export async function assertFacilityStaffScope(user: User, facilityId: string) {
  const facility = await prisma.facility.findUnique({ where: { id: facilityId } });
  if (!facility) throw err.notFound("Obiekt");
  if (user.role === "OPERATOR") return facility;
  if (user.role === "SCHOOL" && user.schoolId && facility.schoolId === user.schoolId) return facility;
  throw err.forbidden("Brak uprawnień do tego obiektu");
}

export async function getSchedule(
  user: User,
  q: { facilityId: string; from: string; to: string },
  at: Date,
): Promise<{ blocks: C.ScheduleBlock[]; bookings: C.Booking[] }> {
  const from = new Date(q.from);
  const to = new Date(q.to);
  assertRange(from, to);
  await assertFacilityStaffScope(user, q.facilityId);
  const [blocks, bookings] = await Promise.all([
    prisma.scheduleBlock.findMany({
      where: { resource: { facilityId: q.facilityId }, startAt: { lt: to }, endAt: { gt: from } },
      orderBy: [{ startAt: "asc" }, { id: "asc" }],
    }),
    prisma.booking.findMany({
      where: {
        resource: { facilityId: q.facilityId },
        startAt: { lt: to },
        endAt: { gt: from },
        status: { in: ["HOLD", "CONFIRMED", "COMPLETED"] },
      },
      orderBy: [{ startAt: "asc" }, { id: "asc" }],
    }),
  ]);
  const anonymize = user.role !== "OPERATOR";
  return {
    blocks: blocks.map(toBlock),
    bookings: bookings
      .map((b) => toBooking(b, { now: at, anonymize }))
      .filter((b) => b.status !== "EXPIRED"),
  };
}

export async function createBlock(
  user: User,
  input: { resourceId: string; startAt: string; endAt: string; type: C.BlockType; reason: string },
  at: Date,
): Promise<C.ScheduleBlock> {
  const startAt = new Date(input.startAt);
  const endAt = new Date(input.endAt);
  if (endAt <= startAt) throw err.validation("endAt musi być po startAt");
  if (endAt.getTime() - startAt.getTime() > 31 * 86_400_000) throw err.validation("Blok nie może przekraczać 31 dni");

  const resource = await prisma.resource.findUnique({ where: { id: input.resourceId } });
  if (!resource) throw err.notFound("Zasób");
  const facility = await assertFacilityStaffScope(user, resource.facilityId);
  if (user.role === "SCHOOL" && input.type === "OPERATOR") {
    throw err.forbidden("Szkoła nie może tworzyć okien operatora MOSiR");
  }

  return withResourceLock(resource.id, async (tx) => {
    if (input.type !== "OPERATOR") {
      // Szkoła/serwis ma pierwszeństwo, ale NIE usuwamy potwierdzonych rezerwacji po cichu -> 409
      const buf = facility.bufferMinutes;
      const conflicts = await tx.booking.findMany({
        where: {
          resourceId: resource.id,
          startAt: { lt: addMinutes(endAt, buf) },
          endAt: { gt: addMinutes(startAt, -buf) },
          ...activeBookingWhere(at),
        },
        select: { id: true },
        orderBy: { startAt: "asc" },
      });
      if (conflicts.length) {
        throw new AppError(
          "SCHEDULE_CONFLICT",
          "Blokada koliduje z istniejącymi rezerwacjami — wymagany osobny proces anulowania/przeniesienia",
          { conflictingBookingIds: conflicts.map((c) => c.id) },
        );
      }
    }
    const block = await tx.scheduleBlock.create({
      data: {
        resourceId: resource.id,
        startAt,
        endAt,
        type: input.type,
        reason: input.reason,
        createdById: user.id,
        createdAt: at,
      },
    });
    await logEvent(tx, {
      facilityId: facility.id,
      type: "SCHEDULE_CHANGED",
      timestamp: at,
      actorId: user.id,
      message: `Dodano blok ${input.type}: ${input.reason}`,
      metadata: { blockId: block.id, resourceId: resource.id, type: input.type },
    });
    return toBlock(block);
  });
}
