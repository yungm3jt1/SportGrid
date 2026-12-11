/**
 * Rezerwacje: HOLD (15 min) -> płatność mock -> CONFIRMED + AccessGrant -> bilet; anulowanie.
 * Spójność: każdy zapis zmieniający zajętość zasobu odbywa się w withResourceLock(resourceId).
 * Wygasanie HOLD jest leniwe (przy odczycie/zapisie) — poprawność nie zależy od crona.
 */
import { isDemoStageOn } from "../demoStage";
import type { Booking, User } from "@prisma/client";
import type * as C from "@/lib/contracts/domain";
import { prisma, withResourceLock, lockBooking, type Tx } from "../db";
import { config } from "../config";
import { decryptCode, encryptCode, hmacCode, newTicketCode } from "../crypto";
import { AppError, err } from "../errors";
import { addMinutes } from "../time";
import { evaluateSlot, isGridSlot, priceFor } from "../domain/slots";
import { loadResourceContexts, minNoticeMinutes } from "./availability";
import { logEvent } from "./events";
import { toBooking } from "../mappers";

const MAX_ACTIVE_HOLDS_PER_USER = 3;

/** Leniwe wygaszenie przeterminowanych HOLD na zasobie (w transakcji z blokadą zasobu). */
export async function expireHolds(tx: Tx, at: Date, where: { resourceId?: string; bookingId?: string }) {
  const expired = await tx.booking.findMany({
    where: {
      status: "HOLD",
      holdExpiresAt: { lte: at },
      ...(where.resourceId ? { resourceId: where.resourceId } : {}),
      ...(where.bookingId ? { id: where.bookingId } : {}),
    },
    include: { resource: { select: { facilityId: true } } },
  });
  if (!expired.length) return 0;
  await tx.booking.updateMany({
    where: { id: { in: expired.map((b) => b.id) }, status: "HOLD" },
    data: { status: "EXPIRED" },
  });
  for (const b of expired) {
    await logEvent(tx, {
      facilityId: b.resource.facilityId,
      type: "BOOKING_HOLD_EXPIRED",
      timestamp: at,
      bookingId: b.id,
      message: "Blokada terminu wygasła (brak płatności w 15 min)",
    });
  }
  return expired.length;
}

export async function createHold(
  user: User,
  input: { resourceId: string; startAt: string; endAt: string; partySize: number; groupId?: string },
  at: Date,
): Promise<{ booking: C.Booking; serverNow: string }> {
  const startAt = new Date(input.startAt);
  const endAt = new Date(input.endAt);
  if (endAt <= startAt) throw err.validation("endAt musi być po startAt");

  if (input.groupId) {
    const group = await prisma.sportsGroup.findUnique({ where: { id: input.groupId } });
    if (!group) throw err.notFound("Grupa");
    if (group.leaderId !== user.id) throw err.forbidden("Tylko lider grupy może rezerwować w jej imieniu");
  }

  const booking = await withResourceLock(input.resourceId, async (tx) => {
    await expireHolds(tx, at, { resourceId: input.resourceId });

    const activeHolds = await tx.booking.count({
      where: { userId: user.id, status: "HOLD", holdExpiresAt: { gt: at } },
    });
    if (activeHolds >= MAX_ACTIVE_HOLDS_PER_USER && !isDemoStageOn()) {
      throw new AppError("RATE_LIMITED", "Masz już maksymalną liczbę aktywnych blokad terminów");
    }

    const [ctx] = await loadResourceContexts(tx, { resourceIds: [input.resourceId] }, startAt, endAt, at);
    if (!ctx) throw err.notFound("Zasób");
    const { resource, facility, school } = ctx;

    if (facility.status !== "ACTIVE") {
      throw new AppError("INVALID_STATE", "Obiekt jest niedostępny (serwis lub wyłączony)", { facilityStatus: facility.status });
    }
    if (facility.bookingMode === "GROUPS_ONLY" && !input.groupId && !isDemoStageOn()) {
      throw new AppError("FORBIDDEN", "Ten obiekt przyjmuje rezerwacje wyłącznie od zarejestrowanych grup");
    }
    if (input.partySize > facility.maxPeople) {
      throw new AppError("CAPACITY_EXCEEDED", `Maksymalnie ${facility.maxPeople} osób w obiekcie`);
    }
    if (startAt < addMinutes(at, isDemoStageOn() ? 0 : minNoticeMinutes(school))) {
      throw err.validation("Termin jest w przeszłości lub zbyt blisko (minimalne wyprzedzenie szkoły)");
    }
    if (!isGridSlot({ startAt, endAt }, ctx.windows, resource.durationMinutes, facility.bufferMinutes)) {
      throw err.validation("Termin nie odpowiada dostępnemu slotowi w oknie MOSiR");
    }

    const verdict = evaluateSlot({ startAt, endAt }, ctx.slotResource, ctx.blockers, ctx.active, input.partySize);
    if (!verdict.ok) {
      if (verdict.reason === "BLOCKED") throw new AppError("SLOT_TAKEN", "Termin zablokowany przez szkołę lub serwis");
      if (verdict.reason === "SLOT_TAKEN") throw new AppError("SLOT_TAKEN", "Termin jest już zajęty");
      throw new AppError("CAPACITY_EXCEEDED", "Brak wystarczającej liczby miejsc", {
        remainingCapacity: verdict.remainingCapacity,
      });
    }

    const created = await tx.booking.create({
      data: {
        userId: user.id,
        groupId: input.groupId ?? null,
        resourceId: resource.id,
        startAt,
        endAt,
        partySize: input.partySize,
        amountGrosze: priceFor(resource, input.partySize),
        status: "HOLD",
        holdExpiresAt: addMinutes(at, config.holdMinutes),
        createdAt: at,
      },
    });
    await logEvent(tx, {
      facilityId: facility.id,
      type: "BOOKING_HOLD",
      timestamp: at,
      actorId: user.id,
      bookingId: created.id,
      message: "Termin zablokowany na 15 minut",
      metadata: { resourceId: resource.id, partySize: input.partySize },
    });
    return created;
  });

  return { booking: toBooking(booking, { now: at }), serverNow: at.toISOString() };
}

async function ownBooking(tx: Tx | typeof prisma, user: User, bookingId: string): Promise<Booking> {
  const b = await tx.booking.findUnique({ where: { id: bookingId } });
  // 404 zamiast 403, by nie ujawniać istnienia cudzych rezerwacji
  if (!b || b.userId !== user.id) throw err.notFound("Rezerwacja");
  return b;
}

function ticketFrom(
  grant: { bookingId: string; validFrom: Date; validUntil: Date; authorizedZoneIds: string[]; codeCiphertext: string },
): C.Ticket {
  return {
    bookingId: grant.bookingId,
    validFrom: grant.validFrom.toISOString(),
    validUntil: grant.validUntil.toISOString(),
    code: decryptCode(grant.codeCiphertext),
    authorizedZoneIds: grant.authorizedZoneIds,
  };
}

export async function payBooking(
  user: User,
  bookingId: string,
  input: { mockPaymentResult: "SUCCESS" | "FAILURE"; idempotencyKey: string },
  at: Date,
): Promise<{ booking: C.Booking; ticket?: C.Ticket }> {
  const result = await prisma.$transaction(
    async (tx): Promise<{ booking: C.Booking; ticket?: C.Ticket } | "EXPIRED"> => {
      await lockBooking(tx, bookingId);
      const booking = await ownBooking(tx, user, bookingId);

      // Powtórzenie z tym samym kluczem -> ten sam wynik, bez nowej płatności
      const previous = await tx.payment.findUnique({
        where: { bookingId_idempotencyKey: { bookingId, idempotencyKey: input.idempotencyKey } },
      });
      if (previous && previous.requestedResult !== input.mockPaymentResult) {
        throw new AppError("IDEMPOTENCY_MISMATCH", "Ten klucz idempotencji użyto już z innym wynikiem płatności");
      }

      if (booking.status === "CONFIRMED") {
        const grant = await tx.accessGrant.findUnique({ where: { bookingId } });
        return {
          booking: toBooking(booking, { now: at }),
          ticket: grant && !grant.revokedAt ? ticketFrom(grant) : undefined,
        };
      }
      if (previous) {
        // poprzednia próba zakończona porażką — zwracamy stan bez ponownego obciążenia
        return { booking: toBooking(booking, { now: at }) };
      }
      if (booking.status === "HOLD" && booking.holdExpiresAt && booking.holdExpiresAt <= at) {
        // zapis EXPIRED musi się zatwierdzić — błąd rzucamy dopiero po commit
        await expireHolds(tx, at, { bookingId });
        return "EXPIRED";
      }
      if (booking.status === "EXPIRED") return "EXPIRED";
      if (booking.status !== "HOLD") {
        throw new AppError("INVALID_STATE", `Nie można opłacić rezerwacji w stanie ${booking.status}`);
      }

      const resource = await tx.resource.findUniqueOrThrow({ where: { id: booking.resourceId } });

      if (input.mockPaymentResult === "FAILURE") {
        await tx.payment.create({
          data: {
            bookingId,
            idempotencyKey: input.idempotencyKey,
            requestedResult: "FAILURE",
            status: "FAILED",
            amountGrosze: booking.amountGrosze,
            createdAt: at,
          },
        });
        await logEvent(tx, {
          facilityId: resource.facilityId,
          type: "PAYMENT_FAILED",
          severity: "WARNING",
          timestamp: at,
          actorId: user.id,
          bookingId,
          message: "Płatność (mock) odrzucona — blokada terminu nadal aktywna",
          metadata: { provider: "MOCK" },
        });
        return { booking: toBooking(booking, { now: at }) };
      }

      await tx.payment.create({
        data: {
          bookingId,
          idempotencyKey: input.idempotencyKey,
          requestedResult: "SUCCESS",
          status: "SUCCEEDED",
          amountGrosze: booking.amountGrosze,
          createdAt: at,
        },
      });
      const confirmed = await tx.booking.update({
        where: { id: bookingId },
        data: { status: "CONFIRMED" },
      });
      const code = newTicketCode();
      const grant = await tx.accessGrant.create({
        data: {
          bookingId,
          authorizedZoneIds: resource.requiredZoneIds,
          // tryb prezentacji: bilet otwiera od razu po zakupie (nie czekamy do startu − 15 min)
          validFrom: isDemoStageOn() && at < addMinutes(booking.startAt, -config.ticketEarlyMinutes) ? at : addMinutes(booking.startAt, -config.ticketEarlyMinutes),
          validUntil: addMinutes(booking.endAt, config.ticketLateMinutes),
          codeHash: hmacCode(code),
          codeCiphertext: encryptCode(code),
          createdAt: at,
        },
      });
      await logEvent(tx, {
        facilityId: resource.facilityId,
        type: "BOOKING_CONFIRMED",
        timestamp: at,
        actorId: user.id,
        bookingId,
        message: booking.amountGrosze === 0 ? "Rezerwacja bezpłatna potwierdzona" : "Płatność (mock) przyjęta, rezerwacja potwierdzona",
        metadata: { amountGrosze: booking.amountGrosze, provider: "MOCK" },
      });
      return { booking: toBooking(confirmed, { now: at }), ticket: ticketFrom(grant) };
    },
    { timeout: 15_000, maxWait: 10_000 },
  );
  if (result === "EXPIRED") throw new AppError("HOLD_EXPIRED", "Blokada terminu wygasła — wybierz termin ponownie");
  return result;
}

export async function getTicket(user: User, bookingId: string, at: Date): Promise<C.Ticket> {
  const booking = await ownBooking(prisma, user, bookingId);
  if (booking.status !== "CONFIRMED" && booking.status !== "COMPLETED") {
    throw new AppError("INVALID_STATE", "Bilet dostępny tylko dla potwierdzonej rezerwacji");
  }
  const grant = await prisma.accessGrant.findUnique({ where: { bookingId } });
  if (!grant) throw err.notFound("Bilet");
  if (grant.revokedAt) throw new AppError("INVALID_STATE", "Bilet został unieważniony");
  void at;
  return ticketFrom(grant);
}

export async function cancelBooking(
  user: User,
  bookingId: string,
  reason: string | undefined,
  at: Date,
): Promise<{ booking: C.Booking; accessRevoked: boolean }> {
  const result = await prisma.$transaction(
    async (tx): Promise<{ booking: C.Booking; accessRevoked: boolean } | "EXPIRED"> => {
      await lockBooking(tx, bookingId);
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        include: { resource: true },
      });
      const isOwner = booking?.userId === user.id;
      if (!booking || (!isOwner && user.role !== "OPERATOR")) throw err.notFound("Rezerwacja");

      if (booking.status === "CANCELLED") {
        return { booking: toBooking(booking, { now: at }), accessRevoked: false };
      }
      if (booking.status === "HOLD" && booking.holdExpiresAt && booking.holdExpiresAt <= at) {
        await expireHolds(tx, at, { bookingId });
        return "EXPIRED";
      }
      if (booking.status !== "HOLD" && booking.status !== "CONFIRMED") {
        throw new AppError("INVALID_STATE", `Nie można anulować rezerwacji w stanie ${booking.status}`);
      }

      const updated = await tx.booking.update({
        where: { id: bookingId },
        data: {
          status: "CANCELLED",
          cancelledAt: at,
          cancelReason: reason ?? (isOwner ? "Anulowane przez użytkownika" : "Anulowane przez operatora"),
        },
      });

      const refunded = await tx.payment.updateMany({
        where: { bookingId, status: "SUCCEEDED" },
        data: { status: "REFUNDED", refundedAt: at },
      });

      let accessRevoked = false;
      const grant = await tx.accessGrant.findUnique({ where: { bookingId } });
      if (grant && !grant.revokedAt) {
        await tx.accessGrant.update({ where: { id: grant.id }, data: { revokedAt: at } });
        await tx.accessCommand.updateMany({
          where: { grantId: grant.id, status: "PENDING" },
          data: { status: "FAILED", reason: "GRANT_REVOKED" },
        });
        accessRevoked = true;
      }

      await logEvent(tx, {
        facilityId: booking.resource.facilityId,
        type: "BOOKING_CANCELLED",
        severity: isOwner ? "INFO" : "WARNING",
        timestamp: at,
        actorId: user.id,
        bookingId,
        message: refunded.count
          ? "Rezerwacja anulowana, zwrot (mock) zarejestrowany, dostęp odwołany"
          : "Rezerwacja anulowana",
        metadata: { refundMock: refunded.count > 0, accessRevoked, byOperator: !isOwner },
      });

      return { booking: toBooking(updated, { now: at }), accessRevoked };
    },
    { timeout: 15_000, maxWait: 10_000 },
  );
  if (result === "EXPIRED") throw new AppError("INVALID_STATE", "Blokada już wygasła");
  return result;
}

export async function listBookings(
  user: User,
  q: { from?: string; to?: string; facilityId?: string; status?: C.BookingStatus; limit: number },
  at: Date,
): Promise<C.Booking[]> {
  if (user.role === "MUNICIPAL") throw err.forbidden("Rola gminy ma dostęp wyłącznie do raportów");
  const where: Record<string, unknown> = {};
  if (q.from) where.endAt = { gt: new Date(q.from) };
  if (q.to) where.startAt = { lt: new Date(q.to) };
  if (q.status) where.status = q.status;
  const resourceFilter: Record<string, unknown> = {};
  if (q.facilityId) resourceFilter.facilityId = q.facilityId;

  let anonymize = false;
  if (user.role === "RESIDENT") {
    where.userId = user.id;
  } else if (user.role === "SCHOOL") {
    if (!user.schoolId) throw err.forbidden();
    resourceFilter.facility = { schoolId: user.schoolId };
    anonymize = true;
  }
  if (Object.keys(resourceFilter).length) where.resource = resourceFilter;

  const rows = await prisma.booking.findMany({
    where,
    orderBy: [{ startAt: "asc" }, { id: "asc" }],
    take: q.limit,
  });
  return rows.map((b) => toBooking(b, { now: at, anonymize }));
}
