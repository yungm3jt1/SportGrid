/**
 * [v0.4] SPORTGRID CONTROL — ESP32 (LED GPIO 4, serwo SG90 GPIO 18) przez prawdziwe handlery tras.
 * Rejestracja → konfiguracja → heartbeat → polecenie → poll ?v=2 → ACK; idempotencja, TTL, błędy, offline,
 * automatyzacje (harmonogram, reguła), szacunek energii. Zgodność wsteczna starego protokołu.
 * Testy nie udają urządzenia „fizycznie” — odgrywają protokół HTTP tak, jak robi to firmware.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { advanceTestClock, now } from "@/server/clock";
import { resetRateLimits } from "@/server/auth";
import { sha256Hex } from "@/server/crypto";
import { runControlTick } from "@/server/services/automation";
import * as provision from "@/app/api/v1/admin/facilities/[id]/devices/route";
import * as adminDevice from "@/app/api/v1/admin/devices/[id]/route";
import * as devConfig from "@/app/api/v1/devices/[id]/config/route";
import * as heartbeat from "@/app/api/v1/devices/[id]/heartbeat/route";
import * as next from "@/app/api/v1/devices/[id]/commands/next/route";
import * as ack from "@/app/api/v1/devices/[id]/commands/[commandId]/ack/route";
import * as ctlDevices from "@/app/api/v1/control/devices/route";
import * as ctlDevice from "@/app/api/v1/control/devices/[id]/route";
import * as ctlOutputs from "@/app/api/v1/control/devices/[id]/outputs/route";
import * as ctlDeviceCommands from "@/app/api/v1/control/devices/[id]/commands/route";
import * as ctlOutput from "@/app/api/v1/control/outputs/[outputId]/route";
import * as ctlCommands from "@/app/api/v1/control/outputs/[outputId]/commands/route";
import * as ctlCommand from "@/app/api/v1/control/commands/[commandId]/route";
import * as ctlAutomations from "@/app/api/v1/control/automations/route";
import * as ctlAutomation from "@/app/api/v1/control/automations/[id]/route";
import * as ctlRun from "@/app/api/v1/control/automations/[id]/run/route";
import * as ctlRuns from "@/app/api/v1/control/automations/[id]/runs/route";
import * as ctlEnergy from "@/app/api/v1/control/energy/route";
import * as ctlEnergySettings from "@/app/api/v1/control/energy-settings/route";
import { call, day, DEVICE_TOKENS, seedTestDb, setClock } from "./helpers";

const OP = "operator-01";
const RES = "res-001";
const DEV = "dev-esp32-test-01";
const OTHER_TOKEN = DEVICE_TOKENS["dev-hall-01-entrance"];
let TOKEN = "";
let LED = "";
let SERVO = "";
let hall01Zone = "";

const hb = (outputs: unknown[] | undefined, extra: Record<string, unknown> = {}) =>
  call(heartbeat.POST, {
    bearer: TOKEN,
    params: { id: DEV },
    body: { doorState: "UNKNOWN", firmwareVersion: "test-fw-1", protocolVersion: 2, uptimeS: 10, rssi: -60, ip: "192.168.0.50", freeHeap: 180000, ...(outputs ? { outputs } : {}), ...extra },
  });
const ledState = (state: "ON" | "OFF") => [
  { key: "led", gpio: 4, state, level: state === "ON" ? 1 : 0, sensorState: null },
  { key: "servo", gpio: 18, state: "LOCKED", level: null, sensorState: null },
];
const poll = (v2 = true) => call(next.GET, { bearer: TOKEN, params: { id: DEV }, query: v2 ? { v: "2" } : {} });
const ackCmd = (commandId: string, body: unknown) => call(ack.POST, { bearer: TOKEN, params: { id: DEV, commandId }, body });
const send = (outputId: string, body: Record<string, unknown>, opts: { as?: string; headers?: Record<string, string> } = {}) =>
  call(ctlCommands.POST, { as: opts.as ?? OP, params: { outputId }, body, headers: opts.headers });
const cmdStatus = (commandId: string) => call(ctlCommand.GET, { as: OP, params: { commandId } });
const detail = () => call(ctlDevice.GET, { as: OP, params: { id: DEV } });
const events = (type: string, commandId?: string) =>
  prisma.event.count({ where: { type, deviceId: DEV, ...(commandId ? { metadata: { path: ["commandId"], equals: commandId } } : {}) } });

/** Pełny cykl jak firmware: poll ?v=2 → ACK SUCCESS ze zgłoszonym stanem. */
async function deliverAndAck(expectedId: string, output: { key: string; state: string; level: number | null }) {
  const p = await poll();
  expect(p.status).toBe(200);
  expect(p.body.command?.id).toBe(expectedId);
  const a = await ackCmd(expectedId, { result: "SUCCESS", output });
  expect(a.status).toBe(200);
  return a;
}

beforeAll(async () => {
  await seedTestDb();
  setClock(day(0), "10:00");
  hall01Zone = (await prisma.zone.findFirstOrThrow({ where: { facilityId: "hall-01" }, orderBy: { id: "asc" } })).id;
});
beforeEach(() => resetRateLimits());

describe("1–3. rejestracja ESP32, przypisanie, uwierzytelnienie urządzenia", () => {
  it("rejestracja z presetem: token jednorazowo, w bazie tylko hash, wyjścia GPIO 4 i 18", async () => {
    const r = await call(provision.POST, {
      as: OP,
      params: { id: "hall-01" },
      body: { id: DEV, zoneId: hall01Zone, name: "ESP32 hala testowa", kind: "LIGHT", adapter: "HTTP_POLL", capabilities: ["LIGHT"], preset: "ESP32_LED_SERVO" },
    });
    expect(r.status).toBe(201);
    TOKEN = r.body.deviceToken;
    expect(typeof TOKEN).toBe("string");
    expect(TOKEN.length).toBeGreaterThan(20);
    const row = await prisma.device.findUniqueOrThrow({ where: { id: DEV } });
    expect(row.tokenHash).toBe(sha256Hex(TOKEN));
    expect(JSON.stringify(row)).not.toContain(TOKEN);
    const outs = r.body.outputs as { key: string; gpio: number; kind: string; id: string; verifiedState: unknown }[];
    expect(outs.map((o) => [o.key, o.kind, o.gpio]).sort()).toEqual([
      ["led", "LIGHT", 4],
      ["servo", "SERVO_ACCESS", 18],
    ]);
    expect(r.body.device.outputs).toHaveLength(2);
    LED = outs.find((o) => o.key === "led")!.id;
    SERVO = outs.find((o) => o.key === "servo")!.id;
    // token nie trafia do dziennika zdarzeń
    const evts = await prisma.event.findMany({ where: { deviceId: DEV } });
    expect(JSON.stringify(evts)).not.toContain(TOKEN);
  });

  it("walidacja GPIO przy rejestracji i dodawaniu wyjścia", async () => {
    const bad = await call(provision.POST, {
      as: OP,
      params: { id: "hall-01" },
      body: { id: "dev-esp32-bad-01", zoneId: hall01Zone, name: "Zły", kind: "LIGHT", adapter: "HTTP_POLL", capabilities: ["LIGHT"], outputs: [{ key: "led", kind: "LIGHT", label: "LED", gpio: 6 }] },
    });
    expect(bad.status).toBe(422);
    expect(bad.body.error.details.reason).toBe("GPIO_RESERVED");
    expect(await prisma.device.findUnique({ where: { id: "dev-esp32-bad-01" } })).toBeNull();

    const inputOnly = await call(ctlOutputs.POST, { as: OP, params: { id: DEV }, body: { key: "led34", kind: "LIGHT", label: "LED 34", gpio: 34 } });
    expect(inputOnly.status).toBe(422);
    expect(inputOnly.body.error.details.reason).toBe("GPIO_INPUT_ONLY");

    const dupGpio = await call(ctlOutputs.POST, { as: OP, params: { id: DEV }, body: { key: "led2", kind: "LIGHT", label: "LED 2", gpio: 4 } });
    expect(dupGpio.status).toBe(409);
    expect(dupGpio.body.error.details.reason).toBe("GPIO_CONFLICT");
    const dupKey = await call(ctlOutputs.POST, { as: OP, params: { id: DEV }, body: { key: "led", kind: "LIGHT", label: "LED 2", gpio: 5 } });
    expect(dupKey.status).toBe(409);
    expect(dupKey.body.error.details.reason).toBe("KEY_TAKEN");
    const sensorClash = await call(ctlOutputs.POST, { as: OP, params: { id: DEV }, body: { key: "led2", kind: "LIGHT", label: "LED 2", gpio: 5, sensorGpio: 18 } });
    expect(sensorClash.status).toBe(409);
  });

  it("PATCH przenosi urządzenie do innego obiektu; strefa spoza obiektu -> 422", async () => {
    const hall02Zone = (await prisma.zone.findFirstOrThrow({ where: { facilityId: "hall-02" } })).id;
    expect((await call(adminDevice.PATCH, { as: OP, method: "PATCH", params: { id: DEV }, body: { facilityId: "hall-02" } })).status).toBe(422);
    expect((await call(adminDevice.PATCH, { as: OP, method: "PATCH", params: { id: DEV }, body: { facilityId: "hall-02", zoneId: hall01Zone } })).status).toBe(422);
    const ok = await call(adminDevice.PATCH, { as: OP, method: "PATCH", params: { id: DEV }, body: { facilityId: "hall-02", zoneId: hall02Zone } });
    expect(ok.status).toBe(200);
    expect(ok.body.device.facilityId).toBe("hall-02");
    expect(await prisma.event.count({ where: { deviceId: DEV, type: "DEVICE_REASSIGNED" } })).toBe(2);
    const back = await call(adminDevice.PATCH, { as: OP, method: "PATCH", params: { id: DEV }, body: { facilityId: "hall-01", zoneId: hall01Zone } });
    expect(back.status).toBe(200);
    expect((await call(adminDevice.PATCH, { as: OP, method: "PATCH", params: { id: "dev-nie-ma" }, body: { name: "xx" } })).status).toBe(404);
  });

  it("mieszkaniec dostaje 403 na każdej trasie CONTROL, brak sesji 401", async () => {
    const routes: ((as?: string) => ReturnType<typeof call>)[] = [
      (as) => call(ctlDevices.GET, { as }),
      (as) => call(ctlDevice.GET, { as, params: { id: DEV } }),
      (as) => call(ctlOutputs.POST, { as, params: { id: DEV }, body: { key: "x1", kind: "LIGHT", label: "xx", gpio: 5 } }),
      (as) => call(ctlDeviceCommands.GET, { as, params: { id: DEV } }),
      (as) => call(ctlOutput.PATCH, { as, method: "PATCH", params: { outputId: LED }, body: { label: "xx" } }),
      (as) => call(ctlCommands.POST, { as, params: { outputId: LED }, body: { action: "SET_OUTPUT", state: "ON", requestId: "rbac-ctl-0001" } }),
      (as) => call(ctlCommand.GET, { as, params: { commandId: "x" } }),
      (as) => call(ctlAutomations.GET, { as }),
      (as) => call(ctlAutomations.POST, { as, body: { outputId: LED, name: "xx", kind: "RULE", onLongerThanMin: 5 } }),
      (as) => call(ctlAutomation.PATCH, { as, method: "PATCH", params: { id: "x" }, body: { enabled: false } }),
      (as) => call(ctlRun.POST, { as, params: { id: "x" }, body: { requestId: "rbac-run-0001" } }),
      (as) => call(ctlRuns.GET, { as, params: { id: "x" } }),
      (as) => call(ctlEnergy.GET, { as }),
      (as) => call(ctlEnergySettings.PATCH, { as, method: "PATCH", body: { pricePlnPerKwh: 1 } }),
      (as) => call(adminDevice.PATCH, { as, method: "PATCH", params: { id: DEV }, body: { name: "xx" } }),
    ];
    for (const [i, r] of routes.entries()) {
      expect((await r(RES)).status, `trasa #${i} jako RESIDENT`).toBe(403);
      expect((await r(undefined)).status, `trasa #${i} bez sesji`).toBe(401);
    }
    // żadne polecenie nie powstało
    expect(await prisma.deviceCommand.count({ where: { deviceId: DEV } })).toBe(0);
  });

  it("/config: zły token 401, token innego urządzenia 403, właściwy 200 z GPIO 4/18 i configVersion", async () => {
    expect((await call(devConfig.GET, { bearer: "zly-token", params: { id: DEV } })).status).toBe(401);
    expect((await call(devConfig.GET, { bearer: OTHER_TOKEN, params: { id: DEV } })).status).toBe(403);
    const r = await call(devConfig.GET, { bearer: TOKEN, params: { id: DEV } });
    expect(r.status).toBe(200);
    expect(r.body.configVersion).toMatch(/^c-[0-9a-f]{6}$/);
    expect(r.body.outputs).toEqual([
      { key: "led", kind: "LIGHT", gpio: 4, activeHigh: true, sensorGpio: null, enabled: true },
      { key: "servo", kind: "SERVO_ACCESS", gpio: 18, closedDeg: 0, openDeg: 90, pulseMs: 3000, sensorGpio: null, enabled: true },
    ]);
  });
});

describe("4. heartbeat ze stanami wyjść", () => {
  it("zapisuje stan zgłoszony; bez czujnika verifiedState = null; telemetria łącza", async () => {
    const r = await hb(ledState("OFF"), { configVersion: "c-000000", configError: null });
    expect(r.status).toBe(200);
    expect(r.body.configVersion).toMatch(/^c-[0-9a-f]{6}$/);
    const d = await detail();
    expect(d.status).toBe(200);
    expect(d.body.device.online).toBe(true);
    expect(d.body.lastHeartbeatAt).toBe(now().toISOString());
    expect(d.body.ip).toBe("192.168.0.50");
    expect(d.body.configVersion).toBe("c-000000");
    expect(d.body.expectedConfigVersion).toBe(r.body.configVersion);
    const led = d.body.outputs.find((o: { key: string }) => o.key === "led");
    expect(led.reportedState).toBe("OFF");
    expect(led.reportedLevel).toBe(0);
    expect(led.verifiedState).toBeNull();
    expect(led.sensorGpio).toBeNull();
    const servo = d.body.outputs.find((o: { key: string }) => o.key === "servo");
    expect(servo.reportedState).toBe("LOCKED");
  });

  it("zmiana GPIO w panelu zmienia configVersion (urządzenie pobierze nową konfigurację)", async () => {
    const before = (await hb(ledState("OFF"))).body.configVersion;
    expect((await call(ctlOutput.PATCH, { as: OP, method: "PATCH", params: { outputId: LED }, body: { gpio: 5 } })).status).toBe(200);
    const mid = (await hb(ledState("OFF"))).body.configVersion;
    expect(mid).not.toBe(before);
    // heartbeat z GPIO 4 (stara konfiguracja w urządzeniu) nie nadpisuje stanu wyjścia na GPIO 5
    expect((await call(ctlOutput.PATCH, { as: OP, method: "PATCH", params: { outputId: LED }, body: { gpio: 4 } })).status).toBe(200);
    expect((await hb(ledState("OFF"))).body.configVersion).toBe(before);
  });
});

describe("5–6. cykl polecenia i idempotencja", () => {
  let onId = "";
  it("SET_OUTPUT ON: 202 REQUESTED → (bez v=2 brak) → DELIVERED → ACK → ACKED, duplikat ACK bez nowego zdarzenia", async () => {
    await hb(ledState("OFF"));
    const r = await send(LED, { action: "SET_OUTPUT", state: "ON", requestId: "req-led-on-0001" });
    expect(r.status).toBe(202);
    expect(r.body.command.status).toBe("REQUESTED");
    expect(r.body.command.actorId).toBe(OP);
    onId = r.body.command.id;
    expect(await events("OUTPUT_COMMAND_REQUESTED", onId)).toBe(1);

    // stary klient (bez ?v=2) — dokładnie stary kształt, bez poleceń wyjść
    const legacy = await poll(false);
    expect(legacy.status).toBe(200);
    expect(legacy.body).toEqual({ command: null, serverNow: now().toISOString() });

    const p1 = await poll();
    expect(p1.body.command).toEqual({ id: onId, type: "SET_OUTPUT", expiresAt: expect.any(String), output: "led", gpio: 4, state: "ON" });
    expect(p1.body.configVersion).toMatch(/^c-/);
    expect((await cmdStatus(onId)).body.command.status).toBe("DELIVERED");
    // ponowne dostarczenie aż do ACK (utrata odpowiedzi po stronie ESP32)
    const p2 = await poll();
    expect(p2.body.command.id).toBe(onId);
    const st = (await cmdStatus(onId)).body.command;
    expect(st.deliveryCount).toBe(2);
    expect(st.status).not.toBe("ACKED"); // nigdy sukces przed ACK

    const a = await ackCmd(onId, { result: "SUCCESS", output: { key: "led", state: "ON", level: 1 } });
    expect(a.status).toBe(200);
    expect(a.body).toEqual({ status: "ACKED" });
    const done = (await cmdStatus(onId)).body.command;
    expect(done.status).toBe("ACKED");
    expect(done.reportedState).toBe("ON");
    expect(done.reportedLevel).toBe(1);
    const led = (await detail()).body.outputs.find((o: { key: string }) => o.key === "led");
    expect(led.reportedState).toBe("ON");
    expect(led.verifiedState).toBeNull();
    expect(led.desiredState).toBe("ON");
    expect(led.activeCommand).toBeNull();
    const ackEvt = await prisma.event.findFirstOrThrow({ where: { type: "OUTPUT_COMMAND_ACKED", metadata: { path: ["commandId"], equals: onId } } });
    expect(ackEvt.message).toContain("ESP32 potwierdził ustawienie wyjścia GPIO 4");
    expect(ackEvt.message).toContain("niezweryfikowany");

    const dup = await ackCmd(onId, { result: "SUCCESS", output: { key: "led", state: "ON", level: 1 } });
    expect(dup.status).toBe(200);
    expect(dup.body.status).toBe("ACKED");
    expect(await events("OUTPUT_COMMAND_ACKED", onId)).toBe(1);
    // po ACK nic do wykonania
    expect((await poll()).body.command).toBeNull();
  });

  it("ten sam requestId: to samo ciało -> 200 i to samo id; inne ciało -> 409 IDEMPOTENCY_MISMATCH", async () => {
    const same = await send(LED, { action: "SET_OUTPUT", state: "ON", requestId: "req-led-on-0001" });
    expect(same.status).toBe(200);
    expect(same.body.command.id).toBe(onId);
    const diff = await send(LED, { action: "SET_OUTPUT", state: "OFF", requestId: "req-led-on-0001" });
    expect(diff.status).toBe(409);
    expect(diff.body.error.code).toBe("IDEMPOTENCY_MISMATCH");
    expect(await prisma.deviceCommand.count({ where: { requestId: "req-led-on-0001" } })).toBe(1);
  });

  it("nagłówek Idempotency-Key jako alias; drugie polecenie w toku -> 409 COMMAND_IN_PROGRESS; niezgodne klucze -> 422", async () => {
    const off = await send(LED, { action: "SET_OUTPUT", state: "OFF" }, { headers: { "idempotency-key": "hdr-led-off-0001" } });
    expect(off.status).toBe(202);
    const again = await send(LED, { action: "SET_OUTPUT", state: "OFF" }, { headers: { "idempotency-key": "hdr-led-off-0001" } });
    expect(again.status).toBe(200);
    expect(again.body.command.id).toBe(off.body.command.id);
    const busy = await send(LED, { action: "SET_OUTPUT", state: "ON", requestId: "req-led-busy-0001" });
    expect(busy.status).toBe(409);
    expect(busy.body.error.code).toBe("INVALID_STATE");
    expect(busy.body.error.details).toMatchObject({ reason: "COMMAND_IN_PROGRESS", commandId: off.body.command.id });
    const mismatch = await send(LED, { action: "SET_OUTPUT", state: "ON", requestId: "req-aaaa-0001" }, { headers: { "idempotency-key": "req-bbbb-0001" } });
    expect(mismatch.status).toBe(422);
    const noKey = await send(LED, { action: "SET_OUTPUT", state: "ON" });
    expect(noKey.status).toBe(422);
    // zła akcja dla rodzaju wyjścia
    const wrong = await send(SERVO, { action: "SET_OUTPUT", state: "ON", requestId: "req-wrong-kind-01" });
    expect(wrong.status).toBe(422);
    expect(wrong.body.error.details.reason).toBe("WRONG_ACTION_FOR_KIND");
    await deliverAndAck(off.body.command.id, { key: "led", state: "OFF", level: 0 });
  });
});

describe("7–8. wygaszanie (TTL) i błąd wykonania", () => {
  it("niedostarczone przed TTL -> EXPIRED NOT_DELIVERED_BEFORE_TTL", async () => {
    await hb(ledState("OFF"));
    const r = await send(LED, { action: "SET_OUTPUT", state: "ON", requestId: "req-exp-00001" });
    advanceTestClock(31_000);
    const s = (await cmdStatus(r.body.command.id)).body.command;
    expect(s.status).toBe("EXPIRED");
    expect(s.reason).toBe("NOT_DELIVERED_BEFORE_TTL");
    expect(await events("OUTPUT_COMMAND_EXPIRED", r.body.command.id)).toBe(1);
  });

  it("dostarczone bez ACK -> EXPIRED NO_ACK_BEFORE_TTL", async () => {
    await hb(ledState("OFF"));
    const r = await send(LED, { action: "SET_OUTPUT", state: "ON", requestId: "req-exp-00002" });
    expect((await poll()).body.command.id).toBe(r.body.command.id);
    advanceTestClock(31_000);
    const s = (await cmdStatus(r.body.command.id)).body.command;
    expect(s.status).toBe("EXPIRED");
    expect(s.reason).toBe("NO_ACK_BEFORE_TTL");
  });

  it("ACK po TTL -> 410 COMMAND_EXPIRED; polecenie nie jest sukcesem, ale zgłoszony stan pinu jest zapisany", async () => {
    await hb(ledState("OFF"));
    const r = await send(LED, { action: "SET_OUTPUT", state: "ON", requestId: "req-exp-00003" });
    expect((await poll()).body.command.id).toBe(r.body.command.id);
    advanceTestClock(31_000);
    const a = await ackCmd(r.body.command.id, { result: "SUCCESS", output: { key: "led", state: "ON", level: 1 } });
    expect(a.status).toBe(410);
    expect(a.body.error.code).toBe("COMMAND_EXPIRED");
    const s = (await cmdStatus(r.body.command.id)).body.command;
    expect(s.status).toBe("EXPIRED");
    expect(s.reason).toBe("ACK_AFTER_TTL");
    // płytka faktycznie zgłosiła ON — to stan GPIO zgłoszony przez ESP32, nie „potwierdzone polecenie”
    const out = await prisma.deviceOutput.findUniqueOrThrow({ where: { id: LED } });
    expect(out.reportedState).toBe("ON");
    await hb(ledState("OFF"));
  });

  it("ACK SUCCESS ze zgłoszonym stanem innym niż żądany -> FAILED READBACK_MISMATCH (nigdy ACKED)", async () => {
    await hb(ledState("OFF"));
    const r = await send(LED, { action: "SET_OUTPUT", state: "ON", requestId: "req-mism-0001" });
    expect((await poll()).body.command.id).toBe(r.body.command.id);
    const a = await ackCmd(r.body.command.id, { result: "SUCCESS", output: { key: "led", state: "OFF", level: 0 } });
    expect(a.status).toBe(200);
    expect(a.body.status).toBe("FAILED");
    const s = (await cmdStatus(r.body.command.id)).body.command;
    expect(s.status).toBe("FAILED");
    expect(s.reason).toBe("READBACK_MISMATCH");
  });

  it("ACK FAILURE -> FAILED z powodem i zdarzeniem WARNING", async () => {
    await hb(ledState("OFF"));
    const r = await send(LED, { action: "SET_OUTPUT", state: "ON", requestId: "req-fail-0001" });
    expect((await poll()).body.command.id).toBe(r.body.command.id);
    const a = await ackCmd(r.body.command.id, { result: "FAILURE", reason: "READBACK_MISMATCH", output: { key: "led", state: "OFF", level: 0 } });
    expect(a.status).toBe(200);
    expect(a.body.status).toBe("FAILED");
    const s = (await cmdStatus(r.body.command.id)).body.command;
    expect(s.status).toBe("FAILED");
    expect(s.reason).toBe("READBACK_MISMATCH");
    const e = await prisma.event.findFirstOrThrow({ where: { type: "OUTPUT_COMMAND_FAILED", metadata: { path: ["commandId"], equals: r.body.command.id } } });
    expect(e.severity).toBe("WARNING");
  });
});

describe("9. urządzenie offline", () => {
  it("serwo do offline -> 503 + zdarzenie; LED do offline -> 202 i wygasa; tick zapisuje DEVICE_OFFLINE raz", async () => {
    await hb(ledState("OFF"));
    advanceTestClock(31_000);
    const servo = await send(SERVO, { action: "PULSE_SERVO", requestId: "req-servo-off-01" });
    expect(servo.status).toBe(503);
    expect(servo.body.error.code).toBe("DEVICE_OFFLINE");
    expect(await events("DEVICE_OFFLINE_ACCESS_ATTEMPT")).toBe(1);
    expect(await prisma.deviceCommand.count({ where: { requestId: "req-servo-off-01" } })).toBe(0);

    const led = await send(LED, { action: "SET_OUTPUT", state: "ON", requestId: "req-led-offl-01" });
    expect(led.status).toBe(202);
    const before = await events("DEVICE_OFFLINE");
    await runControlTick(now());
    await runControlTick(now());
    expect(await events("DEVICE_OFFLINE")).toBe(before + 1);
    expect((await detail()).body.device.online).toBe(false);
    advanceTestClock(31_000);
    expect((await cmdStatus(led.body.command.id)).body.command.status).toBe("EXPIRED");
  });

  it("po powrocie online: PULSE_SERVO dostarczony z kątami i czasem, ACK -> ACKED (zdarzenie WARNING z aktorem)", async () => {
    await hb(ledState("OFF"));
    const r = await send(SERVO, { action: "PULSE_SERVO", requestId: "req-servo-on-01" });
    expect(r.status).toBe(202);
    const p = await poll();
    expect(p.body.command).toEqual({ id: r.body.command.id, type: "PULSE_SERVO", expiresAt: expect.any(String), output: "servo", gpio: 18, durationMs: 3000, openDeg: 90, closedDeg: 0 });
    const a = await ackCmd(r.body.command.id, { result: "SUCCESS", output: { key: "servo", state: "UNLOCKED", level: null } });
    expect(a.body.status).toBe("ACKED");
    const req = await prisma.event.findFirstOrThrow({ where: { type: "OUTPUT_COMMAND_REQUESTED", metadata: { path: ["commandId"], equals: r.body.command.id } } });
    expect(req.severity).toBe("WARNING");
    expect(req.actorId).toBe(OP);
    // serwo wraca — heartbeat zgłasza LOCKED
    await hb(ledState("OFF"));
    const servo = (await detail()).body.outputs.find((o: { key: string }) => o.key === "servo");
    expect(servo.reportedState).toBe("LOCKED");
  });
});

let ruleId = "";
describe("10–11. automatyzacje", () => {
  let scheduleId = "";
  it("walidacja: SCHEDULE bez godziny 422, automatyzacja na serwie 422", async () => {
    expect((await call(ctlAutomations.POST, { as: OP, body: { outputId: LED, name: "Brak", kind: "SCHEDULE" } })).status).toBe(422);
    expect((await call(ctlAutomations.POST, { as: OP, body: { outputId: SERVO, name: "Serwo", kind: "RULE", onLongerThanMin: 5 } })).status).toBe(422);
  });

  it("harmonogram 22:00: 21:59 nic; 22:00 run + polecenie; podwójny tick = jeden run; ACK -> run ACKED; kolejny dzień nowy run", async () => {
    const c = await call(ctlAutomations.POST, { as: OP, body: { outputId: LED, name: "Wyłącz światło 22:00", kind: "SCHEDULE", timeOfDay: "22:00", baselineOnMin: 60 } });
    expect(c.status).toBe(201);
    scheduleId = c.body.automation.id;
    expect(c.body.automation.nextRunAt).toBe(new Date(Date.parse(`${day(0)}T21:00:00.000Z`)).toISOString());

    setClock(day(0), "21:59");
    await hb(ledState("ON"));
    await runControlTick(now());
    expect(await prisma.automationRun.count({ where: { automationId: scheduleId } })).toBe(0);

    setClock(day(0), "22:00");
    await hb(ledState("ON"));
    await runControlTick(now());
    await runControlTick(now());
    const runs = await prisma.automationRun.findMany({ where: { automationId: scheduleId } });
    expect(runs).toHaveLength(1);
    expect(runs[0].slotKey).toBe(day(0));
    expect(runs[0].result).toBe("PENDING");
    const cmd = await prisma.deviceCommand.findUniqueOrThrow({ where: { id: runs[0].commandId! } });
    expect(cmd).toMatchObject({ action: "SET_OUTPUT", desiredState: "OFF", source: "AUTOMATION", automationId: scheduleId });
    expect(await prisma.event.count({ where: { type: "AUTOMATION_FIRED", metadata: { path: ["automationId"], equals: scheduleId } } })).toBe(1);

    await deliverAndAck(cmd.id, { key: "led", state: "OFF", level: 0 });
    const runsResp = await call(ctlRuns.GET, { as: OP, params: { id: scheduleId } });
    expect(runsResp.body.items[0].result).toBe("ACKED");
    expect(runsResp.body.items[0].command.status).toBe("ACKED");
    expect((await prisma.deviceOutput.findUniqueOrThrow({ where: { id: LED } })).reportedState).toBe("OFF");

    setClock(day(1), "22:00");
    await hb(ledState("ON"));
    await runControlTick(now());
    const runs2 = await prisma.automationRun.findMany({ where: { automationId: scheduleId }, orderBy: { firedAt: "asc" } });
    expect(runs2).toHaveLength(2);
    expect(runs2[1].slotKey).toBe(day(1));
    await deliverAndAck(runs2[1].commandId!, { key: "led", state: "OFF", level: 0 });
  });

  it("harmonogram, gdy LED już zgłoszony OFF -> run SKIPPED ALREADY_OFF (też zapisany)", async () => {
    setClock(day(2), "22:00");
    await hb(ledState("OFF"));
    await runControlTick(now());
    const run = await prisma.automationRun.findUniqueOrThrow({ where: { automationId_slotKey: { automationId: scheduleId, slotKey: day(2) } } });
    expect(run.result).toBe("SKIPPED");
    expect(run.reason).toBe("ALREADY_OFF");
    expect(run.commandId).toBeNull();
    const dis = await call(ctlAutomation.PATCH, { as: OP, method: "PATCH", params: { id: scheduleId }, body: { enabled: false } });
    expect(dis.status).toBe(200);
    expect(dis.body.automation.enabled).toBe(false);
  });

  it("reguła „włączone > 1 min”: heartbeat ON, +61 s, tick -> polecenie OFF", async () => {
    setClock(day(2), "23:00");
    const c = await call(ctlAutomations.POST, { as: OP, body: { outputId: LED, name: "Gaś po minucie", kind: "RULE", onLongerThanMin: 1 } });
    expect(c.status).toBe(201);
    ruleId = c.body.automation.id;
    await hb(ledState("OFF"));
    await hb(ledState("ON"));
    const onAt = now();
    await runControlTick(now());
    expect(await prisma.automationRun.count({ where: { automationId: ruleId } })).toBe(0);
    advanceTestClock(61_000);
    await hb(ledState("ON"));
    await runControlTick(now());
    const runs = await prisma.automationRun.findMany({ where: { automationId: ruleId } });
    expect(runs).toHaveLength(1);
    expect(runs[0].slotKey).toBe(`on:${onAt.toISOString()}`);
    expect(runs[0].trigger).toBe("RULE");
    await deliverAndAck(runs[0].commandId!, { key: "led", state: "OFF", level: 0 });
    expect((await prisma.automationRun.findUniqueOrThrow({ where: { id: runs[0].id } })).result).toBe("ACKED");
    await call(ctlAutomation.PATCH, { as: OP, method: "PATCH", params: { id: ruleId }, body: { enabled: false } });
  });

  it("„Uruchom teraz” jest idempotentne po requestId", async () => {
    setClock(day(2), "23:30");
    await hb(ledState("ON"));
    const a = await call(ctlRun.POST, { as: OP, params: { id: ruleId }, body: { requestId: "run-now-000001" } });
    expect(a.status).toBe(202);
    expect(a.body.run.trigger).toBe("MANUAL_TEST");
    const b = await call(ctlRun.POST, { as: OP, params: { id: ruleId }, body: { requestId: "run-now-000001" } });
    expect(b.body.run.id).toBe(a.body.run.id);
    expect(await prisma.deviceCommand.count({ where: { automationId: ruleId, requestId: { startsWith: `auto:${ruleId}:manual:` } } })).toBe(1);
    await deliverAndAck(a.body.run.commandId, { key: "led", state: "OFF", level: 0 });
  });
});

describe("12. szacunek energii", () => {
  it("400 W, OFF potwierdzone, ponowne ON po 30 min, baseline 60 -> 0,2 kWh × 1,00 zł = 0,20 zł (ESTIMATE)", async () => {
    expect((await call(ctlEnergySettings.PATCH, { as: OP, method: "PATCH", body: { pricePlnPerKwh: 1, deviceId: DEV } })).status).toBe(200);
    setClock(day(4), "12:00");
    await hb(ledState("ON"));
    const run = await call(ctlRun.POST, { as: OP, params: { id: ruleId }, body: { requestId: "energy-run-0001" } });
    await deliverAndAck(run.body.run.commandId, { key: "led", state: "OFF", level: 0 });
    advanceTestClock(30 * 60_000);
    await hb(ledState("ON")); // ponowne włączenie (zgłoszone przez ESP32) po 30 min
    advanceTestClock(60 * 60_000);
    const q = { deviceId: DEV, from: `${day(4)}T00:00:00Z`, to: `${day(5)}T00:00:00Z` };
    const r = await call(ctlEnergy.GET, { as: OP, query: q });
    expect(r.status).toBe(200);
    expect(r.body.kind).toBe("ESTIMATE");
    expect(r.body.label).toMatch(/nie pomiar/i);
    const led = r.body.items.find((i: { outputKey: string }) => i.outputKey === "led");
    expect(led).toMatchObject({ nominalPowerW: 400, runsCounted: 1, avoidedHours: 0.5, avoidedKwh: 0.2, avoidedCostPln: 0.2 });
    expect(r.body.totals).toEqual({ avoidedKwh: 0.2, avoidedCostPln: 0.2 });
    expect(r.body.assumptions.join(" ")).toContain("nie zmierzona");

    expect((await call(ctlEnergySettings.PATCH, { as: OP, method: "PATCH", body: { pricePlnPerKwh: 2 } })).body.pricePlnPerKwh).toBe(2);
    expect((await call(ctlEnergy.GET, { as: OP, query: q })).body.totals.avoidedCostPln).toBe(0.4);
    await call(ctlEnergySettings.PATCH, { as: OP, method: "PATCH", body: { pricePlnPerKwh: 1 } });
  });
});

describe("13. zgodność wsteczna i panel", () => {
  it("stary heartbeat i poll (symulator dev-hall-01-entrance) bez nowych pól w odpowiedzi", async () => {
    const h = await call(heartbeat.POST, { bearer: OTHER_TOKEN, params: { id: "dev-hall-01-entrance" }, body: { doorState: "CLOSED", firmwareVersion: "sim-1" } });
    expect(h.status).toBe(200);
    expect(Object.keys(h.body)).toEqual(["serverNow"]);
    const p = await call(next.GET, { bearer: OTHER_TOKEN, params: { id: "dev-hall-01-entrance" } });
    expect(Object.keys(p.body).sort()).toEqual(["command", "serverNow"]);
    expect(await prisma.deviceRuntime.findUnique({ where: { deviceId: "dev-hall-01-entrance" } })).toBeNull();
  });

  it("lista CONTROL zawiera tylko ESP32 z wyjściami; szczegóły z historią i automatyzacjami", async () => {
    const l = await call(ctlDevices.GET, { as: OP });
    expect(l.status).toBe(200);
    expect(l.body.items.map((i: { device: { id: string } }) => i.device.id)).toEqual([DEV]);
    expect(l.body.items[0].facilityName).toBeTruthy();
    const d = await detail();
    expect(d.body.recentCommands.length).toBeGreaterThan(5);
    expect(d.body.automations).toHaveLength(2);
    expect(d.body.offlineAfterMs).toBe(30_000);
    const hist = await call(ctlDeviceCommands.GET, { as: OP, params: { id: DEV }, query: { status: "EXPIRED", limit: 50 } });
    expect(hist.body.items.every((c: { status: string }) => c.status === "EXPIRED")).toBe(true);
    const manual = d.body.recentCommands.find((c: { source: string }) => c.source === "MANUAL");
    expect(manual.actorName).toBeTruthy();
  });
});

describe("14. światło pod rezerwację (BOOKING): check-in zapala, koniec rezerwacji gasi, gdy obiekt wolny", () => {
  let autoId = "";
  let bookingId = "";
  let endAt = new Date(0);

  /** Potwierdzona rezerwacja sali hall-01 (wszystkie strefy, także strefa ESP32) — bez przechodzenia przez HOLD. */
  const booking = (startAt: Date, minutes: number) =>
    prisma.booking.create({
      data: { userId: "res-001", resourceId: "hall-01-main", startAt, endAt: new Date(startAt.getTime() + minutes * 60_000), partySize: 1, amountGrosze: 0, status: "CONFIRMED" },
    });
  const bookingRuns = () => prisma.automationRun.findMany({ where: { automationId: autoId }, orderBy: [{ firedAt: "asc" }, { id: "asc" }] });

  it("tworzenie: kind BOOKING, domyślnie 5 min, zawsze „nie gaś w trakcie rezerwacji”, działa tylko dla LIGHT", async () => {
    setClock(day(6), "21:00");
    const bad = await call(ctlAutomations.POST, { as: OP, body: { outputId: SERVO, name: "Serwo", kind: "BOOKING" } });
    expect(bad.status).toBe(422);
    const c = await call(ctlAutomations.POST, { as: OP, body: { outputId: LED, name: "Światło pod rezerwację", kind: "BOOKING" } });
    expect(c.status).toBe(201);
    expect(c.body.automation).toMatchObject({ kind: "BOOKING", offAfterBookingMin: 5, requireNoBooking: true, action: "ON_OFF" });
    autoId = c.body.automation.id;
  });

  it("check-in (potwierdzone otwarcie wejścia biletem) zapala światło — raz, idempotentnie", async () => {
    await hb(ledState("OFF"));
    const b = await booking(now(), 60);
    bookingId = b.id;
    endAt = b.endAt;
    // prawdziwa ścieżka ACK zamka wejścia: grant + polecenie UNLOCK -> ackCommand -> check-in
    const grant = await prisma.accessGrant.create({
      data: { bookingId, authorizedZoneIds: ["hall-01-z-entrance", "hall-01-z-lockers", "hall-01-z-hall"], validFrom: now(), validUntil: endAt, codeHash: `test-${bookingId}`, codeCiphertext: "x" },
    });
    const cmd = await prisma.accessCommand.create({
      data: { deviceId: "dev-hall-01-entrance", grantId: grant.id, userId: "res-001", requestId: `checkin-${bookingId}`, status: "PENDING", expiresAt: new Date(now().getTime() + 15_000) },
    });
    const { ackCommand } = await import("@/server/services/access");
    const entrance = await prisma.device.findUniqueOrThrow({ where: { id: "dev-hall-01-entrance" } });
    expect(await ackCommand(entrance, cmd.id, { result: "SUCCESS", doorState: "OPEN" }, now())).toEqual({ status: "ACKED" });

    const runs = await bookingRuns();
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ slotKey: `checkin:${bookingId}`, trigger: "CHECK_IN", result: "PENDING" });
    const sent = await prisma.deviceCommand.findUniqueOrThrow({ where: { id: runs[0].commandId! } });
    expect(sent).toMatchObject({ action: "SET_OUTPUT", desiredState: "ON", source: "AUTOMATION" });
    await deliverAndAck(sent.id, { key: "led", state: "ON", level: 1 });
    expect((await prisma.automationRun.findUniqueOrThrow({ where: { id: runs[0].id } })).result).toBe("ACKED");

    // drugie otwarcie w tej samej rezerwacji nie wysyła kolejnego polecenia
    const { onCheckIn } = await import("@/server/services/automation");
    expect(await onCheckIn(bookingId, now())).toBe(0);
    expect(await bookingRuns()).toHaveLength(1);
  });

  it("w trakcie rezerwacji i 4 min po końcu światło się pali", async () => {
    advanceTestClock(30 * 60_000);
    await hb(ledState("ON"));
    await runControlTick(now());
    setClock(day(6), "22:04");
    await hb(ledState("ON"));
    await runControlTick(now());
    expect(await bookingRuns()).toHaveLength(1);
  });

  it("5 min po końcu, ale za chwilę kolejna rezerwacja -> nie gasi (obiekt nie jest wolny)", async () => {
    setClock(day(6), "22:05");
    const nextB = await booking(new Date(endAt.getTime() + 15 * 60_000), 60);
    await hb(ledState("ON"));
    await runControlTick(now());
    expect(await bookingRuns()).toHaveLength(1);
    await prisma.booking.update({ where: { id: nextB.id }, data: { status: "CANCELLED", cancelledAt: now() } });
  });

  it("obiekt wolny -> polecenie OFF z wyzwalaczem BOOKING_END, potwierdzone przez ESP32", async () => {
    advanceTestClock(10_000);
    await hb(ledState("ON"));
    await runControlTick(now());
    const runs = await bookingRuns();
    expect(runs).toHaveLength(2);
    expect(runs[1]).toMatchObject({ slotKey: `end:${bookingId}`, trigger: "BOOKING_END" });
    const sent = await prisma.deviceCommand.findUniqueOrThrow({ where: { id: runs[1].commandId! } });
    expect(sent.desiredState).toBe("OFF");
    await deliverAndAck(sent.id, { key: "led", state: "OFF", level: 0 });
    // kolejne ticki nic nie robią
    await hb(ledState("OFF"));
    await runControlTick(now());
    expect(await bookingRuns()).toHaveLength(2);
    expect(await prisma.event.count({ where: { type: "AUTOMATION_FIRED", metadata: { path: ["automationId"], equals: autoId } } })).toBe(2);
    await call(ctlAutomation.PATCH, { as: OP, method: "PATCH", params: { id: autoId }, body: { enabled: false } });
  });
});
