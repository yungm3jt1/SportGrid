/**
 * Dostęp do drzwi i device API.
 *
 * Zasady:
 *  - /access/unlock tworzy JEDNORAZOWĄ komendę z krótkim TTL — nigdy trwałe open=true.
 *  - Komenda jest odpytywana przez urządzenie (HTTP_POLL) lub obsługiwana przez wbudowany
 *    mock adapter (VIRTUAL). Przy każdym wydaniu komendy urządzeniu grant jest sprawdzany ponownie.
 *  - ACK impulsu != stan czujnika drzwi. Przechowujemy oba (status komendy + reportedDoorState/doorState).
 *  - ACK idempotentny: duplikat nie zmienia stanu i nie tworzy kolejnego zdarzenia.
 *
 * Ograniczenia (uczciwie): między wydaniem komendy urządzeniu a fizycznym impulsem jest okno wyścigu
 * (do TTL). Anulowanie w tym oknie oznacza komendę jako FAILED, ale nie cofnie impulsu, który urządzenie
 * już wykonało. Urządzenie offline nie dostanie komendy; jej TTL wygaśnie — brak „fałszywego sukcesu”.
 */
import { isDemoStageOn } from "../demoStage";
import type { AccessCommand, Device, User } from "@prisma/client";
import type * as C from "@/lib/contracts/domain";
import type { CommandStatusResponse, NextCommandResponse } from "@/lib/contracts/api";
import { prisma, type Tx } from "../db";
import { config } from "../config";
import { AppError, err } from "../errors";
import { isDeviceOnline } from "../mappers";
import { logEvent } from "./events";

const UNLOCK_KINDS = new Set(["LOCK", "GATE", "TURNSTILE"]);
/** Alert baterii zamka poniżej tego progu (PRD MOSiR: „alert poniżej 20%”). Ten sam próg w panelu. */
export const BATTERY_LOW_PERCENT = 20;

/** Powód, dla którego grant nie pozwala dziś na otwarcie (null = OK). Sprawdzany przy unlock i przy wydaniu. */
async function grantProblem(
  db: Tx | typeof prisma,
  grantId: string,
  device: Device,
  at: Date,
): Promise<string | null> {
  const grant = await db.accessGrant.findUnique({
    where: { id: grantId },
    include: { booking: { include: { resource: { include: { facility: true } } } } },
  });
  if (!grant) return "GRANT_NOT_FOUND";
  if (grant.revokedAt) return "GRANT_REVOKED";
  if (grant.booking.status !== "CONFIRMED") return "BOOKING_NOT_ACTIVE";
  const stage = isDemoStageOn();
  if (at < grant.validFrom && !stage) return "NOT_YET_VALID";
  if (at >= grant.validUntil) return "GRANT_EXPIRED";
  const facility = grant.booking.resource.facility;
  if (facility.id !== device.facilityId) return "WRONG_FACILITY";
  if (!grant.authorizedZoneIds.includes(device.zoneId)) return "WRONG_ZONE";
  if (facility.status !== "ACTIVE") return "FACILITY_UNAVAILABLE";
  // Aktualna polityka szkoły: blokada SCHOOL/MAINTENANCE w tej chwili ma pierwszeństwo
  const blocking = await db.scheduleBlock.count({
    where: {
      resourceId: grant.booking.resourceId,
      type: { in: ["SCHOOL", "MAINTENANCE"] },
      startAt: { lte: at },
      endAt: { gt: at },
    },
  });
  if (blocking > 0 && !stage) return "SCHOOL_POLICY_BLOCK";
  return null;
}

const PROBLEM_MESSAGES: Record<string, string> = {
  GRANT_NOT_FOUND: "Brak uprawnienia dostępu dla tej rezerwacji",
  GRANT_REVOKED: "Uprawnienie zostało odwołane",
  BOOKING_NOT_ACTIVE: "Rezerwacja nie jest aktywna",
  NOT_YET_VALID: "Bilet nie jest jeszcze ważny",
  GRANT_EXPIRED: "Bilet wygasł",
  WRONG_FACILITY: "To urządzenie należy do innego obiektu",
  WRONG_ZONE: "Bilet nie obejmuje tej strefy",
  FACILITY_UNAVAILABLE: "Obiekt jest niedostępny",
  SCHOOL_POLICY_BLOCK: "Obiekt jest teraz zarezerwowany przez szkołę lub serwis",
};

export async function requestUnlock(
  user: User,
  input: { bookingId: string; deviceId: string; requestId: string },
  at: Date,
): Promise<{ commandId: string; status: "PENDING"; expiresAt: string }> {
  // Idempotencja: ten sam requestId użytkownika -> ta sama komenda (podwójne kliknięcie nie daje 2 impulsów)
  const existing = await prisma.accessCommand.findUnique({
    where: { userId_requestId: { userId: user.id, requestId: input.requestId } },
  });
  if (existing) {
    if (existing.deviceId !== input.deviceId) {
      throw new AppError("IDEMPOTENCY_MISMATCH", "requestId użyty dla innego urządzenia");
    }
    return { commandId: existing.id, status: "PENDING", expiresAt: existing.expiresAt.toISOString() };
  }

  const booking = await prisma.booking.findUnique({ where: { id: input.bookingId }, include: { grant: true } });
  if (!booking || booking.userId !== user.id) throw err.notFound("Rezerwacja");
  const device = await prisma.device.findUnique({ where: { id: input.deviceId } });
  if (!device) throw err.notFound("Urządzenie");
  if (!UNLOCK_KINDS.has(device.kind) || !device.capabilities.includes("UNLOCK")) {
    throw err.forbidden("To urządzenie nie obsługuje otwierania");
  }
  if (!booking.grant) throw new AppError("FORBIDDEN", "Rezerwacja nie ma aktywnego biletu");

  const problem = await grantProblem(prisma, booking.grant.id, device, at);
  if (problem) {
    await logEvent(prisma, {
      facilityId: device.facilityId,
      type: "ACCESS_DENIED",
      severity: "WARNING",
      timestamp: at,
      actorId: user.id,
      bookingId: booking.id,
      deviceId: device.id,
      message: `Odmowa otwarcia: ${PROBLEM_MESSAGES[problem] ?? problem}`,
      metadata: { reason: problem },
    });
    const code = problem === "GRANT_EXPIRED" ? "COMMAND_EXPIRED" : "FORBIDDEN";
    throw new AppError(code, PROBLEM_MESSAGES[problem] ?? "Brak dostępu", { reason: problem });
  }

  // tryb prezentacji: zamek bez łączności obsługuje wbudowany adapter wirtualny (patrz processVirtual)
  if (!isDeviceOnline(device, at) && !isDemoStageOn()) {
    await logEvent(prisma, {
      facilityId: device.facilityId,
      type: "DEVICE_OFFLINE_ACCESS_ATTEMPT",
      severity: "CRITICAL",
      timestamp: at,
      actorId: user.id,
      bookingId: booking.id,
      deviceId: device.id,
      message: "Próba otwarcia przy urządzeniu offline — wymagany plan B (kontakt z operatorem)",
      metadata: { lastSeenAt: device.lastSeenAt?.toISOString() ?? null },
    });
    throw new AppError("DEVICE_OFFLINE", "Urządzenie jest offline — skontaktuj się z operatorem (plan B)", {
      deviceId: device.id,
    });
  }

  const expiresAt = new Date(at.getTime() + config.unlockCommandTtlMs);
  let command: AccessCommand;
  try {
    command = await prisma.accessCommand.create({
      data: {
        deviceId: device.id,
        grantId: booking.grant.id,
        userId: user.id,
        requestId: input.requestId,
        type: "UNLOCK",
        status: "PENDING",
        expiresAt,
        createdAt: at,
      },
    });
  } catch (e) {
    // wyścig dwóch identycznych żądań — zwróć zwycięzcę
    const winner = await prisma.accessCommand.findUnique({
      where: { userId_requestId: { userId: user.id, requestId: input.requestId } },
    });
    if (!winner) throw e;
    return { commandId: winner.id, status: "PENDING", expiresAt: winner.expiresAt.toISOString() };
  }
  await logEvent(prisma, {
    facilityId: device.facilityId,
    type: "UNLOCK_REQUESTED",
    timestamp: at,
    actorId: user.id,
    bookingId: booking.id,
    deviceId: device.id,
    message: "Wysłano jednorazowe polecenie otwarcia",
    metadata: { commandId: command.id, ttlMs: config.unlockCommandTtlMs, adapter: device.adapter },
  });
  return { commandId: command.id, status: "PENDING", expiresAt: expiresAt.toISOString() };
}

/** Wygaszenie przeterminowanych PENDING (leniwe) */
async function expireCommands(db: Tx | typeof prisma, at: Date, where: { deviceId?: string; id?: string }) {
  const stale = await db.accessCommand.findMany({
    where: { status: "PENDING", expiresAt: { lte: at }, ...where },
    include: { device: true },
  });
  for (const c of stale) {
    const r = await db.accessCommand.updateMany({
      where: { id: c.id, status: "PENDING" },
      data: { status: "EXPIRED", reason: c.deliveredAt ? "NO_ACK_BEFORE_TTL" : "NOT_DELIVERED_BEFORE_TTL" },
    });
    if (r.count) {
      await logEvent(db, {
        facilityId: c.device.facilityId,
        type: "UNLOCK_EXPIRED",
        severity: "WARNING",
        timestamp: at,
        deviceId: c.deviceId,
        message: "Polecenie otwarcia wygasło bez potwierdzenia urządzenia",
        metadata: { commandId: c.id, delivered: Boolean(c.deliveredAt) },
      });
    }
  }
}

/**
 * Wbudowany mock adapter (VIRTUAL): po VIRTUAL_DEVICE_LATENCY_MS „wykonuje” impuls i wysyła ACK.
 * Przetwarzanie leniwe przy odczycie statusu — bez timerów, deterministyczne w testach.
 */
async function processVirtual(command: AccessCommand & { device: Device }, at: Date) {
  const d = command.device;
  const stage = isDemoStageOn();
  // tryb prezentacji: zamek offline (np. wyłączony symulator) zachowuje się jak wirtualny i nie „psuje się”
  const virtual = d.adapter === "VIRTUAL" || (stage && !isDeviceOnline(d, at));
  if (!virtual || command.status !== "PENDING") return;
  if (d.simulatedFault && !stage) return; // awaria: nic nie odpowie, komenda wygaśnie
  if (at.getTime() - command.createdAt.getTime() < config.virtualDeviceLatencyMs) return;
  if (command.expiresAt <= at) return;
  const problem = await grantProblem(prisma, command.grantId, d, at);
  if (problem) {
    await prisma.accessCommand.updateMany({
      where: { id: command.id, status: "PENDING" },
      data: { status: "FAILED", reason: problem },
    });
    return;
  }
  const hasSensor = d.capabilities.includes("DOOR_SENSOR");
  await recordAck(d, command.id, { result: "SUCCESS", doorState: hasSensor ? "OPEN" : undefined }, at, true);
}

export async function getCommandStatus(user: User, commandId: string, at: Date): Promise<CommandStatusResponse> {
  let command = await prisma.accessCommand.findUnique({ where: { id: commandId }, include: { device: true } });
  if (!command || (command.userId !== user.id && user.role !== "OPERATOR")) throw err.notFound("Polecenie");
  await processVirtual(command, at);
  await expireCommands(prisma, at, { id: commandId });
  command = await prisma.accessCommand.findUniqueOrThrow({ where: { id: commandId }, include: { device: true } });
  return {
    commandId: command.id,
    status: command.status,
    ackAt: command.ackAt?.toISOString() ?? null,
    reason: command.reason,
    reportedDoorState: command.reportedDoorState,
  };
}

// ---------------- Device API (token urządzenia) ----------------

/** Kontakt urządzenia (lastSeenAt + DEVICE_ONLINE). [v0.4] eksport — używa go też device API CONTROL. */
export async function touch(device: Device, at: Date, data: Partial<Pick<Device, "doorState" | "batteryPercent" | "firmwareVersion">> = {}) {
  const wasOnline = isDeviceOnline(device, at);
  await prisma.device.update({ where: { id: device.id }, data: { lastSeenAt: at, ...data } });
  if (!wasOnline && device.adapter === "HTTP_POLL") {
    await logEvent(prisma, {
      facilityId: device.facilityId,
      type: "DEVICE_ONLINE",
      timestamp: at,
      deviceId: device.id,
      message: "Urządzenie ponownie online",
    });
  }
}

export async function nextCommand(device: Device, at: Date): Promise<NextCommandResponse> {
  await touch(device, at);
  await expireCommands(prisma, at, { deviceId: device.id });
  // Najstarsza aktualna komenda; przed wydaniem ponownie weryfikujemy grant
  for (;;) {
    const c = await prisma.accessCommand.findFirst({
      where: { deviceId: device.id, status: "PENDING", expiresAt: { gt: at } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    if (!c) return { command: null, serverNow: at.toISOString() };
    const problem = await grantProblem(prisma, c.grantId, device, at);
    if (problem) {
      await prisma.accessCommand.updateMany({
        where: { id: c.id, status: "PENDING" },
        data: { status: "FAILED", reason: problem },
      });
      await logEvent(prisma, {
        facilityId: device.facilityId,
        type: "UNLOCK_CANCELLED",
        severity: "WARNING",
        timestamp: at,
        deviceId: device.id,
        message: `Polecenie wycofane przed wykonaniem: ${PROBLEM_MESSAGES[problem] ?? problem}`,
        metadata: { commandId: c.id, reason: problem },
      });
      continue;
    }
    if (!c.deliveredAt) await prisma.accessCommand.update({ where: { id: c.id }, data: { deliveredAt: at } });
    return { command: { id: c.id, type: "UNLOCK", expiresAt: c.expiresAt.toISOString() }, serverNow: at.toISOString() };
  }
}

async function recordAck(
  device: Device,
  commandId: string,
  input: { result: "SUCCESS" | "FAILURE"; doorState?: C.DoorState; reason?: string },
  at: Date,
  simulated = false,
): Promise<{ status: "ACKED" | "FAILED" }> {
  // pierwsze potwierdzone otwarcie z biletu = check-in (ustawiane tylko przy świeżym ACK, nie przy duplikacie)
  let checkInBookingId: string | null = null;
  let checkInActor: string | null = null;
  const result = await prisma.$transaction(async (tx): Promise<{ status: "ACKED" | "FAILED" } | "EXPIRED"> => {
    await tx.$queryRaw`SELECT id FROM "AccessCommand" WHERE id = ${commandId} FOR UPDATE`;
    const c = await tx.accessCommand.findUnique({ where: { id: commandId } });
    if (!c || c.deviceId !== device.id) throw err.notFound("Polecenie");
    // Duplikat ACK: zwracamy zapisany wynik, bez zmian i bez nowego zdarzenia
    if (c.status === "ACKED" || c.status === "FAILED") return { status: c.status };
    if (c.status === "EXPIRED" || c.expiresAt <= at) {
      if (c.status === "PENDING") {
        await tx.accessCommand.update({ where: { id: c.id }, data: { status: "EXPIRED", reason: "ACK_AFTER_TTL" } });
      }
      await logEvent(tx, {
        facilityId: device.facilityId,
        type: "ACK_AFTER_TTL",
        severity: "WARNING",
        timestamp: at,
        deviceId: device.id,
        message: "Urządzenie potwierdziło polecenie po czasie ważności",
        metadata: { commandId: c.id },
      });
      // zapis EXPIRED + zdarzenie muszą się zatwierdzić — błąd zwracamy po commit
      return "EXPIRED";
    }
    const status = input.result === "SUCCESS" ? "ACKED" : "FAILED";
    await tx.accessCommand.update({
      where: { id: c.id },
      data: {
        status,
        ackAt: at,
        reason: input.result === "FAILURE" ? (input.reason ?? "DEVICE_FAILURE") : null,
        reportedDoorState: input.doorState ?? null,
      },
    });
    if (input.doorState) {
      await tx.device.update({ where: { id: device.id }, data: { doorState: input.doorState } });
    }
    const grant = await tx.accessGrant.findUnique({ where: { id: c.grantId }, select: { bookingId: true } });
    if (status === "ACKED" && grant) {
      checkInBookingId = grant.bookingId;
      checkInActor = c.userId;
    }
    await logEvent(tx, {
      facilityId: device.facilityId,
      type: status === "ACKED" ? "UNLOCK_ACKED" : "UNLOCK_FAILED",
      severity: status === "ACKED" ? "INFO" : "WARNING",
      timestamp: at,
      actorId: c.userId,
      bookingId: grant?.bookingId ?? null,
      deviceId: device.id,
      message:
        status === "ACKED"
          ? input.doorState === "OPEN"
            ? "Polecenie wykonane, czujnik potwierdza otwarcie"
            : "Polecenie wykonane (impuls) — brak potwierdzenia czujnika"
          : `Urządzenie zgłosiło błąd wykonania${input.reason ? `: ${input.reason}` : ""}`,
      metadata: { commandId: c.id, doorState: input.doorState ?? null, simulated },
    });
    return { status };
  });
  if (result === "EXPIRED") throw new AppError("COMMAND_EXPIRED", "Polecenie wygasło");
  if (checkInBookingId) {
    // światło pod rezerwację (automatyzacje BOOKING); import dynamiczny — automation → control → access (cykl)
    try {
      const { onCheckIn, onStageOpen } = await import("./automation");
      await onCheckIn(checkInBookingId, at);
      if (isDemoStageOn()) await onStageOpen(commandId, checkInActor, at);
    } catch (e) {
      // automatyzacja nie może zepsuć otwarcia drzwi
      console.error("[check-in]", checkInBookingId, e instanceof Error ? e.message : e);
    }
  }
  return result;
}

export async function ackCommand(
  device: Device,
  commandId: string,
  input: { result: "SUCCESS" | "FAILURE"; doorState?: C.DoorState; reason?: string },
  at: Date,
) {
  await touch(device, at);
  return recordAck(device, commandId, input, at);
}

export async function heartbeat(
  device: Device,
  input: { doorState: C.DoorState; batteryPercent?: number; firmwareVersion?: string },
  at: Date,
): Promise<{ serverNow: string }> {
  const battery = input.batteryPercent !== undefined ? Math.round(input.batteryPercent) : undefined;
  await touch(device, at, {
    doorState: input.doorState,
    ...(battery !== undefined ? { batteryPercent: battery } : {}),
    ...(input.firmwareVersion ? { firmwareVersion: input.firmwareVersion } : {}),
  });
  // próg z wymagań MOSiR: alert poniżej 20% (jedno zdarzenie przy przejściu przez próg)
  if (battery !== undefined && battery < BATTERY_LOW_PERCENT && (device.batteryPercent ?? 100) >= BATTERY_LOW_PERCENT) {
    await logEvent(prisma, {
      facilityId: device.facilityId,
      type: "DEVICE_BATTERY_LOW",
      severity: "WARNING",
      timestamp: at,
      deviceId: device.id,
      message: `Niski poziom baterii (${battery}%)`,
    });
  }
  return { serverNow: at.toISOString() };
}

export async function recordCountEvent(
  device: Device,
  input: { eventId: string; observedAt: string; direction: "IN" | "OUT"; confidence: number },
  at: Date,
): Promise<{ accepted: true }> {
  if (!device.capabilities.includes("COUNT")) throw err.forbidden("Urządzenie nie jest licznikiem");
  const observedAt = new Date(input.observedAt);
  if (Math.abs(observedAt.getTime() - at.getTime()) > 24 * 3600_000) {
    throw err.validation("observedAt poza dopuszczalnym zakresem");
  }
  const dup = await prisma.countEvent.findUnique({ where: { eventId: input.eventId } });
  if (dup) return { accepted: true }; // deduplikacja
  try {
    await prisma.countEvent.create({
      data: { eventId: input.eventId, deviceId: device.id, observedAt, direction: input.direction, confidence: input.confidence },
    });
  } catch {
    return { accepted: true };
  }
  await touch(device, at);
  if (input.confidence < 0.5) {
    await logEvent(prisma, {
      facilityId: device.facilityId,
      type: "COUNT_LOW_CONFIDENCE",
      severity: "WARNING",
      timestamp: at,
      deviceId: device.id,
      message: "Licznik: niska pewność detekcji — szacunek, wymaga weryfikacji operatora",
      metadata: { eventId: input.eventId, confidence: input.confidence },
    });
  }
  return { accepted: true };
}

/** Szacowana obecność vs partySize w bieżącym slocie — tylko alert, nigdy blokada. */
export async function occupancyCheck(facilityId: string, at: Date) {
  const devices = await prisma.device.findMany({ where: { facilityId, capabilities: { has: "COUNT" } } });
  if (!devices.length) return null;
  const active = await prisma.booking.findMany({
    where: { resource: { facilityId }, status: "CONFIRMED", startAt: { lte: at }, endAt: { gt: at } },
  });
  const since = active.length ? new Date(Math.min(...active.map((b) => b.startAt.getTime())) - 30 * 60_000) : at;
  const events = await prisma.countEvent.findMany({
    where: { deviceId: { in: devices.map((d) => d.id) }, observedAt: { gte: since, lte: at } },
  });
  const ins = events.filter((e) => e.direction === "IN").length;
  const outs = events.filter((e) => e.direction === "OUT").length;
  const estimated = Math.max(0, ins - outs);
  const expected = active.reduce((s, b) => s + b.partySize, 0);
  return { estimatedOccupancy: estimated, expectedParticipants: expected, mismatch: estimated > expected };
}
