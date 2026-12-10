/**
 * Dostęp i device API: unlock -> poll -> ACK, idempotencja, duplikat ACK, TTL, offline, zła strefa,
 * odwołanie przed wykonaniem, token urządzenia ograniczony do deviceId, wirtualny adapter, licznik.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { advanceTestClock, now } from "@/server/clock";
import { resetRateLimits } from "@/server/auth";
import * as hold from "@/app/api/v1/bookings/hold/route";
import * as pay from "@/app/api/v1/bookings/[id]/pay/route";
import * as cancel from "@/app/api/v1/bookings/[id]/cancel/route";
import * as unlock from "@/app/api/v1/access/unlock/route";
import * as commandStatus from "@/app/api/v1/access/commands/[id]/route";
import * as next from "@/app/api/v1/devices/[id]/commands/next/route";
import * as ack from "@/app/api/v1/devices/[id]/commands/[commandId]/ack/route";
import * as heartbeat from "@/app/api/v1/devices/[id]/heartbeat/route";
import * as countEvents from "@/app/api/v1/devices/[id]/count-events/route";
import * as devices from "@/app/api/v1/devices/route";
import { call, day, DEVICE_TOKENS, freeSlot, seedTestDb, setClock, setClockAt } from "./helpers";

const HALL01_DEV = "dev-hall-01-entrance";
const HALL01_TOKEN = DEVICE_TOKENS[HALL01_DEV];
const COUNTER_TOKEN = DEVICE_TOKENS["dev-pool-01-counter"];

async function book(as: string, facilityId: string, date: string, partySize: number, extra: Record<string, unknown> = {}, resourceId?: string) {
  const slot = await freeSlot(facilityId, date, "15:00", partySize, resourceId);
  const h = await call(hold.POST, { as, body: { resourceId: slot.resourceId, startAt: slot.startAt, endAt: slot.endAt, partySize, ...extra } });
  expect(h.status).toBe(201);
  const p = await call(pay.POST, { as, params: { id: h.body.booking.id }, body: { mockPaymentResult: "SUCCESS", requestId: `pay-${h.body.booking.id}` } });
  expect(p.status).toBe(200);
  return { id: h.body.booking.id as string, slot, ticket: p.body.ticket };
}

const nextFor = (deviceId: string, bearer: string) => call(next.GET, { bearer, params: { id: deviceId } });
const ackFor = (deviceId: string, commandId: string, bearer: string, body: unknown) =>
  call(ack.POST, { bearer, params: { id: deviceId, commandId }, body });
const unlockReq = (as: string, bookingId: string, deviceId: string, requestId: string) =>
  call(unlock.POST, { as, body: { bookingId, deviceId, requestId } });
const status = (as: string, id: string) => call(commandStatus.GET, { as, params: { id } });

let hall01: Awaited<ReturnType<typeof book>>;
let hall02: Awaited<ReturnType<typeof book>>;
let pool: Awaited<ReturnType<typeof book>>;

beforeAll(async () => {
  await seedTestDb();
  setClock(day(0), "10:00");
  // hall-01: tylko grupy, min. 24 h wyprzedzenia, urządzenie HTTP_POLL (symulator/ESP32)
  hall01 = await book("res-002", "hall-01", day(2), 10, { groupId: "grp-01" });
  hall02 = await book("res-040", "hall-02", day(1), 8, {}, "hall-02-main");
  pool = await book("res-041", "pool-01", day(1), 2);
});
beforeEach(() => resetRateLimits());

describe("device API — token per urządzenie", () => {
  it("brak tokenu 401, token innego urządzenia 403", async () => {
    expect((await call(next.GET, { params: { id: HALL01_DEV } })).status).toBe(401);
    expect((await nextFor(HALL01_DEV, COUNTER_TOKEN)).status).toBe(403);
    expect((await nextFor(HALL01_DEV, "zly-token")).status).toBe(401);
  });
  it("token użytkownika (operatora) nie działa jako token urządzenia", async () => {
    const { login } = await import("./helpers");
    const op = await login("operator-01");
    expect((await nextFor(HALL01_DEV, op)).status).toBe(401);
  });
});

describe("unlock przez urządzenie HTTP_POLL (symulator / ESP32)", () => {
  it("przed ważnością biletu -> 403 NOT_YET_VALID", async () => {
    setClockAt(new Date(Date.parse(hall01.slot.startAt) - 60 * 60_000));
    const r = await unlockReq("res-002", hall01.id, HALL01_DEV, "req-too-early-01");
    expect(r.status).toBe(403);
    expect(r.body.error.details.reason).toBe("NOT_YET_VALID");
  });

  it("urządzenie offline -> 503 + zdarzenie CRITICAL (plan B), brak komendy", async () => {
    setClockAt(new Date(Date.parse(hall01.slot.startAt) - 5 * 60_000));
    const r = await unlockReq("res-002", hall01.id, HALL01_DEV, "req-offline-0001");
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe("DEVICE_OFFLINE");
    expect(await prisma.accessCommand.count({ where: { requestId: "req-offline-0001" } })).toBe(0);
    expect(await prisma.event.count({ where: { type: "DEVICE_OFFLINE_ACCESS_ATTEMPT", deviceId: HALL01_DEV } })).toBe(1);
  });

  it("pending -> poll -> ACK; podwójne kliknięcie = jedna komenda; duplikat ACK bez zmian", async () => {
    const hb = await call(heartbeat.POST, { bearer: HALL01_TOKEN, params: { id: HALL01_DEV }, body: { doorState: "CLOSED", firmwareVersion: "sim-0.1" } });
    expect(hb.status).toBe(200);
    const a = await unlockReq("res-002", hall01.id, HALL01_DEV, "req-happy-path-01");
    const b = await unlockReq("res-002", hall01.id, HALL01_DEV, "req-happy-path-01");
    expect(a.status).toBe(202);
    expect(a.body.status).toBe("PENDING");
    expect(b.body.commandId).toBe(a.body.commandId);
    expect(Date.parse(a.body.expiresAt) - now().getTime()).toBe(15_000); // krótki TTL z serwera

    // status przed ACK: nadal PENDING (UI nie pokazuje sukcesu)
    expect((await status("res-002", a.body.commandId)).body.status).toBe("PENDING");

    const n1 = await nextFor(HALL01_DEV, HALL01_TOKEN);
    expect(n1.status).toBe(200);
    expect(n1.body.command).toMatchObject({ id: a.body.commandId, type: "UNLOCK" });
    expect(n1.body.serverNow).toBeDefined();

    const ack1 = await ackFor(HALL01_DEV, a.body.commandId, HALL01_TOKEN, { result: "SUCCESS", doorState: "OPEN" });
    expect(ack1.body).toEqual({ status: "ACKED" });
    const eventsAfterFirst = await prisma.event.count({ where: { type: "UNLOCK_ACKED", deviceId: HALL01_DEV } });
    const ack2 = await ackFor(HALL01_DEV, a.body.commandId, HALL01_TOKEN, { result: "SUCCESS", doorState: "OPEN" });
    expect(ack2.body).toEqual({ status: "ACKED" });
    expect(await prisma.event.count({ where: { type: "UNLOCK_ACKED", deviceId: HALL01_DEV } })).toBe(eventsAfterFirst);

    const s = await status("res-002", a.body.commandId);
    expect(s.body).toMatchObject({ status: "ACKED", reportedDoorState: "OPEN" });
    // po ACK urządzenie nie dostaje tej komendy ponownie
    expect((await nextFor(HALL01_DEV, HALL01_TOKEN)).body.command).toBeNull();
    // stan czujnika zapisany osobno od statusu komendy
    expect((await prisma.device.findUniqueOrThrow({ where: { id: HALL01_DEV } })).doorState).toBe("OPEN");
  });

  it("ACK bez czujnika nie zmienia doorState; FAILURE = FAILED", async () => {
    const a = await unlockReq("res-002", hall01.id, HALL01_DEV, "req-failure-0001");
    await nextFor(HALL01_DEV, HALL01_TOKEN);
    const r = await ackFor(HALL01_DEV, a.body.commandId, HALL01_TOKEN, { result: "FAILURE", reason: "MOTOR_JAM" });
    expect(r.body).toEqual({ status: "FAILED" });
    expect((await status("res-002", a.body.commandId)).body).toMatchObject({ status: "FAILED", reason: "MOTOR_JAM" });
  });

  it("TTL: komenda nieodebrana wygasa; stara komenda nie jest wydawana; spóźniony ACK -> 410", async () => {
    const a = await unlockReq("res-002", hall01.id, HALL01_DEV, "req-ttl-expiry-01");
    advanceTestClock(16_000);
    await call(heartbeat.POST, { bearer: HALL01_TOKEN, params: { id: HALL01_DEV }, body: { doorState: "CLOSED" } });
    const n = await nextFor(HALL01_DEV, HALL01_TOKEN);
    expect(n.body.command).toBeNull();
    expect((await status("res-002", a.body.commandId)).body.status).toBe("EXPIRED");
    const late = await ackFor(HALL01_DEV, a.body.commandId, HALL01_TOKEN, { result: "SUCCESS" });
    expect(late.status).toBe(410);
    // zapis EXPIRED i zdarzenie zostały zatwierdzone mimo błędu
    expect(await prisma.event.count({ where: { type: "ACK_AFTER_TTL", deviceId: HALL01_DEV } })).toBe(1);
  });

  it("restart urządzenia: ponowne odpytanie zwraca tę samą (aktualną) komendę z ID do deduplikacji", async () => {
    const a = await unlockReq("res-002", hall01.id, HALL01_DEV, "req-restart-0001");
    const n1 = await nextFor(HALL01_DEV, HALL01_TOKEN);
    const n2 = await nextFor(HALL01_DEV, HALL01_TOKEN);
    expect(n1.body.command.id).toBe(a.body.commandId);
    expect(n2.body.command.id).toBe(a.body.commandId);
    await ackFor(HALL01_DEV, a.body.commandId, HALL01_TOKEN, { result: "SUCCESS" });
  });

  it("anulowanie przed wykonaniem: pending -> FAILED (GRANT_REVOKED), urządzenie nic nie dostaje", async () => {
    const a = await unlockReq("res-002", hall01.id, HALL01_DEV, "req-before-cancel");
    const c = await call(cancel.POST, { as: "res-002", params: { id: hall01.id }, body: {} });
    expect(c.body.accessRevoked).toBe(true);
    expect((await nextFor(HALL01_DEV, HALL01_TOKEN)).body.command).toBeNull();
    expect((await status("res-002", a.body.commandId)).body).toMatchObject({ status: "FAILED", reason: "GRANT_REVOKED" });
    const again = await unlockReq("res-002", hall01.id, HALL01_DEV, "req-after-cancel");
    expect(again.status).toBe(403);
  });
});

describe("unlock przez wbudowany adapter VIRTUAL", () => {
  it("zła strefa, inny obiekt, urządzenie bez UNLOCK -> 403; inny użytkownik -> 404", async () => {
    setClockAt(new Date(Date.parse(hall02.slot.startAt) + 5 * 60_000));
    const zone = await unlockReq("res-040", hall02.id, "dev-hall-02-fitness", "req-wrong-zone-1");
    expect(zone.status).toBe(403);
    expect(zone.body.error.details.reason).toBe("WRONG_ZONE");
    const fac = await unlockReq("res-040", hall02.id, "dev-pitch-01-gate", "req-wrong-fac-01");
    expect(fac.body.error.details.reason).toBe("WRONG_FACILITY");
    expect((await unlockReq("res-040", hall02.id, "dev-hall-01-lights", "req-lights-0001")).status).toBe(403);
    expect((await unlockReq("res-041", hall02.id, "dev-hall-02-entrance", "req-not-mine-01")).status).toBe(404);
    expect(await prisma.event.count({ where: { type: "ACCESS_DENIED", metadata: { path: ["reason"], equals: "WRONG_ZONE" }, deviceId: "dev-hall-02-fitness", actorId: "res-040" } })).toBe(1);
  });

  it("PENDING do czasu „wykonania”, potem ACKED z potwierdzeniem czujnika", async () => {
    const a = await unlockReq("res-040", hall02.id, "dev-hall-02-entrance", "req-virtual-0001");
    expect(a.status).toBe(202);
    expect((await status("res-040", a.body.commandId)).body.status).toBe("PENDING");
    advanceTestClock(1_200);
    const s = await status("res-040", a.body.commandId);
    expect(s.body).toMatchObject({ status: "ACKED", reportedDoorState: "OPEN" });
    expect(s.body.ackAt).toBeTruthy();
  });

  it("mieszkaniec widzi tylko urządzenia swojej aktywnej rezerwacji", async () => {
    const r = await call(devices.GET, { as: "res-040" });
    expect(r.status).toBe(200);
    const ids = r.body.items.map((d: any) => d.id);
    expect(ids).toContain("dev-hall-02-entrance");
    // strefa fitness nie należy do biletu sali głównej; urządzenia bez UNLOCK nie są pokazywane
    expect(ids).not.toContain("dev-hall-02-fitness");
    expect(ids).not.toContain("dev-hall-01-lights");
    expect(r.body.items.every((d: any) => d.capabilities.includes("UNLOCK"))).toBe(true);
    expect(JSON.stringify(r.body)).not.toContain("tokenHash");
    // mieszkaniec bez aktywnych biletów nie widzi żadnych urządzeń
    const fresh = await call(devices.GET, { as: "res-099" });
    const grants = await prisma.accessGrant.count({ where: { booking: { userId: "res-099", status: "CONFIRMED" }, revokedAt: null, validUntil: { gt: now() } } });
    if (grants === 0) expect(fresh.body.items).toEqual([]);
  });

  it("bilet po czasie -> 410 GRANT_EXPIRED", async () => {
    setClockAt(new Date(Date.parse(hall02.slot.endAt) + 16 * 60_000));
    const r = await unlockReq("res-040", hall02.id, "dev-hall-02-entrance", "req-expired-grant");
    expect(r.status).toBe(410);
    expect(r.body.error.details.reason).toBe("GRANT_EXPIRED");
  });

  it("awaria kołowrotu basenu (scenariusz D) -> 503, bez fałszywego sukcesu", async () => {
    setClockAt(new Date(Date.parse(pool.slot.startAt) - 5 * 60_000));
    const r = await unlockReq("res-041", pool.id, "dev-pool-01-turnstile", "req-pool-offline");
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe("DEVICE_OFFLINE");
  });
});

describe("licznik wejść (count-events)", () => {
  it("deduplikacja eventId, tylko urządzenia z COUNT, niska pewność = alert", async () => {
    const body = { eventId: "evt-count-test-0001", observedAt: new Date(Date.parse(pool.slot.startAt)).toISOString(), direction: "IN", confidence: 0.4 };
    const r1 = await call(countEvents.POST, { bearer: COUNTER_TOKEN, params: { id: "dev-pool-01-counter" }, body });
    const r2 = await call(countEvents.POST, { bearer: COUNTER_TOKEN, params: { id: "dev-pool-01-counter" }, body });
    expect(r1.body).toEqual({ accepted: true });
    expect(r2.body).toEqual({ accepted: true });
    expect(await prisma.countEvent.count({ where: { eventId: body.eventId } })).toBe(1);
    expect(await prisma.event.count({ where: { type: "COUNT_LOW_CONFIDENCE", metadata: { path: ["eventId"], equals: body.eventId } } })).toBe(1);
    const wrong = await call(countEvents.POST, { bearer: HALL01_TOKEN, params: { id: HALL01_DEV }, body: { ...body, eventId: "evt-count-test-0002" } });
    expect(wrong.status).toBe(403);
  });
});
