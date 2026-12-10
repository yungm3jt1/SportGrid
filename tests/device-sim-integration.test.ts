/**
 * Integracja: PRAWDZIWA logika symulatora Agenta 3 (packages/device-sim: SmartGateDevice + createHttpTransport)
 * przeciw PRAWDZIWYM handlerom device API i bazie testowej. fetch symulatora jest kierowany in-process
 * do handlerów tras (bez sieci), zegar serwera kontrolowany.
 *
 * Pełny łańcuch: hold -> płatność -> bilet -> unlock -> poll -> impuls elementu wykonawczego -> ACK -> ACKED.
 * To jest SYMULACJA — test nie dotyczy fizycznego ESP32.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { advanceTestClock } from "@/server/clock";
import { resetRateLimits } from "@/server/auth";
import * as hold from "@/app/api/v1/bookings/hold/route";
import * as pay from "@/app/api/v1/bookings/[id]/pay/route";
import * as ticket from "@/app/api/v1/bookings/[id]/ticket/route";
import * as cancel from "@/app/api/v1/bookings/[id]/cancel/route";
import * as unlock from "@/app/api/v1/access/unlock/route";
import * as commandStatus from "@/app/api/v1/access/commands/[id]/route";
import * as next from "@/app/api/v1/devices/[id]/commands/next/route";
import * as ack from "@/app/api/v1/devices/[id]/commands/[commandId]/ack/route";
import * as heartbeat from "@/app/api/v1/devices/[id]/heartbeat/route";
import { SmartGateDevice, MemoryStore } from "../packages/device-sim/src/device.ts";
import { createHttpTransport } from "../packages/device-sim/src/http-transport.ts";
import type { DeviceTransport } from "../packages/device-sim/src/types.ts";
import { call, day, DEVICE_TOKENS, freeSlot, seedTestDb, setClock, setClockAt } from "./helpers";

const DEV = "dev-hall-01-entrance";
const TOKEN = DEVICE_TOKENS[DEV];

/** fetch symulatora -> handlery tras Next (in-process). */
const routeFetch: typeof fetch = async (input, init) => {
  const req = new Request(String(input), init as RequestInit);
  const p = new URL(req.url).pathname;
  let m: RegExpMatchArray | null;
  if ((m = p.match(/^\/api\/v1\/devices\/([^/]+)\/commands\/next$/))) return next.GET(req, { params: Promise.resolve({ id: decodeURIComponent(m[1]) }) });
  if ((m = p.match(/^\/api\/v1\/devices\/([^/]+)\/heartbeat$/))) return heartbeat.POST(req, { params: Promise.resolve({ id: decodeURIComponent(m[1]) }) });
  if ((m = p.match(/^\/api\/v1\/devices\/([^/]+)\/commands\/([^/]+)\/ack$/)))
    return ack.POST(req, { params: Promise.resolve({ id: decodeURIComponent(m[1]), commandId: decodeURIComponent(m[2]) }) });
  return new Response(JSON.stringify({ error: { code: "NOT_FOUND", message: p } }), { status: 404 });
};

class CountingDoor {
  pulses = 0;
  state: "OPEN" | "CLOSED" = "CLOSED";
  fail = false;
  async pulse() {
    if (this.fail) throw new Error("actuator fault (sim)");
    this.pulses++;
    this.state = "OPEN";
  }
  read() {
    return this.state;
  }
}

function makeDevice(opts: { token?: string; store?: MemoryStore; door?: CountingDoor; transport?: DeviceTransport } = {}) {
  const door = opts.door ?? new CountingDoor();
  const store = opts.store ?? new MemoryStore();
  const transport = opts.transport ?? createHttpTransport({ baseUrl: "http://localhost", deviceId: DEV, token: opts.token ?? TOKEN, fetchImpl: routeFetch });
  const logs: string[] = [];
  const device = new SmartGateDevice({ deviceId: DEV, transport, actuator: door, sensor: door, store, log: (e, d) => logs.push(`${e} ${JSON.stringify(d ?? {})}`) });
  return { device, door, store, logs, transport };
}

let bookingId = "";
let slotStart = "";

beforeAll(async () => {
  await seedTestDb();
  setClock(day(0), "10:00");
  // Pełny przepływ mieszkańca (lider grupy — sala LO 103 przyjmuje tylko grupy, urządzenie HTTP_POLL)
  const slot = await freeSlot("hall-01", day(2), "17:00", 10);
  const h = await call(hold.POST, { as: "res-002", body: { resourceId: slot.resourceId, startAt: slot.startAt, endAt: slot.endAt, partySize: 10, groupId: "grp-01" } });
  expect(h.status).toBe(201);
  const p = await call(pay.POST, { as: "res-002", params: { id: h.body.booking.id }, body: { mockPaymentResult: "SUCCESS" }, headers: { "idempotency-key": "sim-flow-pay-0001" } });
  expect(p.body.booking.status).toBe("CONFIRMED");
  const t = await call(ticket.GET, { as: "res-002", params: { id: h.body.booking.id } });
  expect(t.body.authorizedZoneIds).toContain("hall-01-z-entrance");
  bookingId = h.body.booking.id;
  slotStart = slot.startAt;
});
beforeEach(() => resetRateLimits());

const unlockReq = (requestId: string) => call(unlock.POST, { as: "res-002", body: { bookingId, deviceId: DEV, requestId } });
const statusOf = (id: string) => call(commandStatus.GET, { as: "res-002", params: { id } });

describe("symulator SmartGate ↔ backend (HTTP_POLL)", () => {
  it("zły token: poll kończy się API_ERROR 401, brak impulsu", async () => {
    const { device, door } = makeDevice({ token: "zly-token-urzadzenia" });
    const out = await device.pollOnce();
    expect(out).toMatchObject({ kind: "API_ERROR", status: 401 });
    expect(door.pulses).toBe(0);
  });

  it("heartbeat z ułamkowym poziomem baterii (jak w symulatorze: 86.99) jest przyjmowany i zaokrąglany", async () => {
    // regresja: wcześniej schemat wymagał liczby całkowitej -> 422 na każdy heartbeat symulatora
    const door = new CountingDoor();
    const transport = createHttpTransport({ baseUrl: "http://localhost", deviceId: DEV, token: TOKEN, fetchImpl: routeFetch });
    const device = new SmartGateDevice({ deviceId: DEV, transport, actuator: door, sensor: door, store: new MemoryStore(), battery: () => 86.99 });
    const hb = await device.heartbeatOnce();
    expect(hb.ok).toBe(true);
    const row = await prisma.device.findUniqueOrThrow({ where: { id: DEV } });
    expect(row.batteryPercent).toBe(87);
    expect(row.firmwareVersion).toBe("sim-0.2.0");
  });

  it("pełny łańcuch: unlock -> poll -> impuls -> ACK -> ACKED + stan czujnika + zdarzenia", async () => {
    setClockAt(new Date(Date.parse(slotStart) - 5 * 60_000));
    const { device, door, logs } = makeDevice();
    // przed heartbeat urządzenie jest offline -> brak komendy, plan B
    expect((await unlockReq("sim-flow-offline-1")).status).toBe(503);

    const hb = await device.heartbeatOnce();
    expect(hb.ok).toBe(true);
    const u = await unlockReq("sim-flow-unlock-01");
    expect(u.status).toBe(202);
    expect((await statusOf(u.body.commandId)).body.status).toBe("PENDING");

    const out = await device.pollOnce();
    expect(out).toMatchObject({ kind: "EXECUTED", commandId: u.body.commandId, ackDelivered: true });
    expect(door.pulses).toBe(1);

    const s = await statusOf(u.body.commandId);
    expect(s.body).toMatchObject({ status: "ACKED", reportedDoorState: "OPEN" });
    const types = (await prisma.event.findMany({ where: { metadata: { path: ["commandId"], equals: u.body.commandId } }, orderBy: { timestamp: "asc" } })).map((e) => e.type);
    expect(types).toEqual(["UNLOCK_REQUESTED", "UNLOCK_ACKED"]);
    // logi symulatora nie zawierają tokenu
    expect(logs.join("\n")).not.toContain(TOKEN);
    // kolejny poll: nic do zrobienia
    expect((await device.pollOnce()).kind).toBe("IDLE");
  });

  it("zgubiony ACK: impuls raz, ACK ponowiony przy następnym cyklu, backend idempotentny", async () => {
    const base = makeDevice();
    let dropAcks = true;
    const flaky: DeviceTransport = {
      nextCommand: () => base.transport.nextCommand(),
      heartbeat: (b) => base.transport.heartbeat(b),
      ack: async (id, b) => {
        if (dropAcks) {
          const { NetworkError } = await import("../packages/device-sim/src/types.ts");
          throw new NetworkError("ack lost (test)");
        }
        return base.transport.ack(id, b);
      },
    };
    const { device, door, store } = makeDevice({ transport: flaky });
    const u = await unlockReq("sim-flow-lostack-1");
    const out1 = await device.pollOnce();
    expect(out1).toMatchObject({ kind: "EXECUTED", ackDelivered: false });
    expect(store.pendingAcks().size).toBe(1);
    expect((await statusOf(u.body.commandId)).body.status).toBe("PENDING");

    dropAcks = false;
    const out2 = await device.pollOnce(); // najpierw flush zaległego ACK; serwer nie poda już komendy
    expect(out2.kind).toBe("IDLE");
    expect(door.pulses).toBe(1);
    expect((await statusOf(u.body.commandId)).body.status).toBe("ACKED");
  });

  it("restart urządzenia w trakcie: ponownie podana komenda nie daje drugiego impulsu", async () => {
    const store = new MemoryStore();
    const door = new CountingDoor();
    // pierwsze wcielenie: odbiera komendę, ale ACK nie dochodzi i proces „pada”
    const first = makeDevice({ store, door });
    const u = await unlockReq("sim-flow-restart-1");
    const cmd = await first.transport.nextCommand();
    expect(cmd.command?.id).toBe(u.body.commandId);
    store.markSeen(u.body.commandId);
    store.setPendingAck(u.body.commandId, { result: "SUCCESS", doorState: "OPEN" });
    // drugie wcielenie z tym samym trwałym stanem
    const second = makeDevice({ store, door });
    await second.device.pollOnce();
    expect(door.pulses).toBe(0); // impuls nigdy nie powtórzony przez nową instancję
    expect((await statusOf(u.body.commandId)).body.status).toBe("ACKED");
  });

  it("TTL: komenda nieodebrana w 15 s wygasa — urządzenie jej nie dostaje i nie wykonuje", async () => {
    const { device, door } = makeDevice();
    const u = await unlockReq("sim-flow-ttl-0001");
    advanceTestClock(16_000);
    await device.heartbeatOnce();
    expect((await device.pollOnce()).kind).toBe("IDLE");
    expect(door.pulses).toBe(0);
    expect((await statusOf(u.body.commandId)).body.status).toBe("EXPIRED");
  });

  it("awaria elementu wykonawczego: ACK FAILURE -> status FAILED (plan B)", async () => {
    const door = new CountingDoor();
    door.fail = true;
    const { device } = makeDevice({ door });
    const u = await unlockReq("sim-flow-fault-001");
    const out = await device.pollOnce();
    expect(out).toMatchObject({ kind: "REJECTED", ack: { result: "FAILURE", reason: "ACTUATOR_ERROR" } });
    expect((await statusOf(u.body.commandId)).body).toMatchObject({ status: "FAILED", reason: "ACTUATOR_ERROR" });
  });

  it("anulowanie rezerwacji przed odebraniem komendy: urządzenie nic nie dostaje, grant odwołany", async () => {
    const { device, door } = makeDevice();
    const u = await unlockReq("sim-flow-cancel-01");
    const c = await call(cancel.POST, { as: "res-002", params: { id: bookingId }, body: {} });
    expect(c.body.accessRevoked).toBe(true);
    expect((await device.pollOnce()).kind).toBe("IDLE");
    expect(door.pulses).toBe(0);
    expect((await statusOf(u.body.commandId)).body).toMatchObject({ status: "FAILED", reason: "GRANT_REVOKED" });
    expect((await unlockReq("sim-flow-after-cnl")).status).toBe(403);
  });
});
