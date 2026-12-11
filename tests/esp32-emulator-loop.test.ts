/**
 * [v0.4] CONTROL end-to-end bez płytki: EMULATOR TESTOWY (scripts/esp32-emulator.ts — ten sam protokół co
 * firmware edge/esp32/sportgrid_control, NIE fizyczny ESP32) rozmawia po PRAWDZIWYM HTTP (node:http na
 * losowym porcie) z PRAWDZIWYMI handlerami device API i bazą testową. Operator działa przez handlery CONTROL.
 *
 * Pętla: rejestracja (preset LED GPIO 4 + SG90 GPIO 18) → /config → heartbeat → polecenie z panelu →
 * REQUESTED → DELIVERED (poll ?v=2) → ACKED (ACK z urządzenia) → stan zgłoszony w heartbeat;
 * idempotencja (Idempotency-Key), duplikat dostarczenia (re-ACK bez ponownego wykonania), błąd wykonania,
 * automatyzacja harmonogramu (AutomationRun + DeviceCommand), utrata łączności → OFFLINE + EXPIRED.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { advanceTestClock, now } from "@/server/clock";
import { resetRateLimits } from "@/server/auth";
import { runControlTick } from "@/server/services/automation";
import * as provision from "@/app/api/v1/admin/facilities/[id]/devices/route";
import * as devConfig from "@/app/api/v1/devices/[id]/config/route";
import * as heartbeat from "@/app/api/v1/devices/[id]/heartbeat/route";
import * as next from "@/app/api/v1/devices/[id]/commands/next/route";
import * as ack from "@/app/api/v1/devices/[id]/commands/[commandId]/ack/route";
import * as ctlDevice from "@/app/api/v1/control/devices/[id]/route";
import * as ctlCommands from "@/app/api/v1/control/outputs/[outputId]/commands/route";
import * as ctlCommand from "@/app/api/v1/control/commands/[commandId]/route";
import * as ctlAutomations from "@/app/api/v1/control/automations/route";
import * as ctlRun from "@/app/api/v1/control/automations/[id]/run/route";
import * as ctlEnergy from "@/app/api/v1/control/energy/route";
import { startEmulator, type EmulatorHandle } from "../scripts/esp32-emulator";
import { call, day, seedTestDb, setClock } from "./helpers";

const OP = "operator-01";
const DEV = "dev-esp32-emu-loop-01";
let TOKEN = "";
let LED = "";
let SERVO = "";
let baseUrl = "";
let server: http.Server;
let emu: EmulatorHandle | null = null;
const emuLog: string[] = [];

type Ctx = { params: Promise<Record<string, string>> };
type H = (req: Request, ctx: Ctx) => Promise<Response>;
const ROUTES: [RegExp, string, H, string[]][] = [
  [/^\/api\/v1\/devices\/([^/]+)\/config$/, "GET", devConfig.GET as H, ["id"]],
  [/^\/api\/v1\/devices\/([^/]+)\/heartbeat$/, "POST", heartbeat.POST as H, ["id"]],
  [/^\/api\/v1\/devices\/([^/]+)\/commands\/next$/, "GET", next.GET as H, ["id"]],
  [/^\/api\/v1\/devices\/([^/]+)\/commands\/([^/]+)\/ack$/, "POST", ack.POST as H, ["id", "commandId"]],
];

/** Minimalny serwer HTTP: prawdziwe gniazdo TCP, żądanie -> handler trasy Next (jak `next dev`). */
function startHttp(): Promise<string> {
  server = http.createServer(async (req, res) => {
    try {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const hit = ROUTES.find(([re, m]) => m === req.method && re.test(url.pathname));
      if (!hit) {
        res.writeHead(404, { "content-type": "application/json" }).end(JSON.stringify({ error: { code: "NOT_FOUND" } }));
        return;
      }
      const m = url.pathname.match(hit[0])!;
      const params = Object.fromEntries(hit[3].map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const r = await hit[2](new Request(url, { method: req.method, headers, body }), { params: Promise.resolve(params) });
      res.writeHead(r.status, Object.fromEntries(r.headers.entries())).end(Buffer.from(await r.arrayBuffer()));
    } catch (e) {
      res.writeHead(500).end(String(e));
    }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

async function waitFor<T>(what: string, fn: () => Promise<T | null | undefined | false>, timeoutMs = 10_000): Promise<T> {
  const end = Date.now() + timeoutMs;
  let last: unknown;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v as T;
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`timeout: ${what}${last ? ` (${String(last)})` : ""}\n--- emulator log ---\n${emuLog.slice(-30).join("\n")}`);
}

const detail = () => call(ctlDevice.GET, { as: OP, params: { id: DEV } });
const output = async (key: string) => ((await detail()).body.outputs as { key: string; reportedState: string | null; verifiedState: unknown; activeCommand: unknown }[]).find((o) => o.key === key)!;
const cmdStatus = async (id: string) => (await call(ctlCommand.GET, { as: OP, params: { commandId: id } })).body.command;
const send = (outputId: string, body: Record<string, unknown>, key: string) =>
  call(ctlCommands.POST, { as: OP, params: { outputId }, body, headers: { "idempotency-key": key } });

/** Wysyła polecenie i śledzi przejścia statusów widziane przez panel (bez założenia sukcesu przed ACK). */
async function sendAndTrack(outputId: string, body: Record<string, unknown>, key: string) {
  const r = await send(outputId, body, key);
  expect(r.status, JSON.stringify(r.body)).toBe(202);
  const id = r.body.command.id as string;
  const seen = [r.body.command.status as string];
  const final = await waitFor(`terminal status of ${id}`, async () => {
    const c = await cmdStatus(id);
    if (seen[seen.length - 1] !== c.status) seen.push(c.status);
    return ["ACKED", "FAILED", "EXPIRED"].includes(c.status) ? c : null;
  });
  return { id, seen, final };
}

beforeAll(async () => {
  await seedTestDb();
  setClock(day(0), "10:00");
  baseUrl = await startHttp();
}, 120_000);
beforeEach(() => resetRateLimits());
afterAll(async () => {
  await emu?.stop();
  await new Promise((r) => server?.close(r));
});

describe("ESP32 CONTROL — pętla end-to-end z emulatorem protokołu (nie fizyczny ESP32)", () => {
  it("rejestracja przez API operatora (preset LED+serwo) zwraca jednorazowy token", async () => {
    const zone = await prisma.zone.findFirstOrThrow({ where: { facilityId: "hall-01" }, orderBy: { id: "asc" } });
    const r = await call(provision.POST, {
      as: OP,
      params: { id: "hall-01" },
      body: { id: DEV, zoneId: zone.id, name: "ESP32 pętla e2e", kind: "LIGHT", adapter: "HTTP_POLL", capabilities: ["LIGHT"], preset: "ESP32_LED_SERVO" },
    });
    expect(r.status).toBe(201);
    TOKEN = r.body.deviceToken;
    LED = r.body.outputs.find((o: { key: string }) => o.key === "led").id;
    SERVO = r.body.outputs.find((o: { key: string }) => o.key === "servo").id;
    expect(TOKEN.length).toBeGreaterThan(20);
  });

  it("emulator pobiera /config (GPIO 4/18), wysyła heartbeat -> urządzenie online, stan zgłoszony OFF/LOCKED", async () => {
    emu = startEmulator({ baseUrl, deviceId: DEV, deviceToken: TOKEN, pollMs: 200, heartbeatMs: 1000, log: (l) => emuLog.push(l) });
    await waitFor("config applied", async () => emu!.state.configVersion);
    expect([...emu.state.outputs.values()].map((o) => [o.key, o.gpio])).toEqual([
      ["led", 4],
      ["servo", 18],
    ]);
    const d = await waitFor("online + reported", async () => {
      const b = (await detail()).body;
      return b.device.online && b.lastHeartbeatAt && b.outputs.every((o: { reportedState: string | null }) => o.reportedState) ? b : null;
    });
    expect(d.firmwareVersion).toBe("emu-1.0.0");
    expect(d.configVersion).toBe(d.expectedConfigVersion);
    expect(d.outputs.find((o: { key: string }) => o.key === "led").reportedState).toBe("OFF");
    expect(d.outputs.find((o: { key: string }) => o.key === "servo").reportedState).toBe("LOCKED");
    // brak czujnika => stan niezweryfikowany (null), niezależnie od zgłoszonego stanu GPIO
    expect(d.outputs.every((o: { verifiedState: unknown }) => o.verifiedState === null)).toBe(true);
  });

  it("LED ON: REQUESTED -> DELIVERED -> ACKED dopiero po ACK; emulator wykonał; stan zgłoszony ON", async () => {
    const { id, seen, final } = await sendAndTrack(LED, { action: "SET_OUTPUT", state: "ON" }, "emu-led-on-0001");
    expect(seen[0]).toBe("REQUESTED");
    expect(final.status).toBe("ACKED");
    expect(final.reportedState).toBe("ON");
    expect(emu!.state.executed).toContain(id);
    expect(emu!.state.outputs.get("led")!.on).toBe(true);
    await waitFor("reported ON", async () => (await output("led")).reportedState === "ON");
    const row = await prisma.deviceCommand.findUniqueOrThrow({ where: { id } });
    expect(row.deliveredAt).not.toBeNull();
    expect(row.ackAt).not.toBeNull();
    expect(row.source).toBe("MANUAL");
    expect(row.gpio).toBe(4);
  });

  it("ten sam Idempotency-Key -> to samo polecenie, bez drugiego wiersza i bez ponownego wykonania", async () => {
    const before = emu!.state.executed.length;
    const again = await send(LED, { action: "SET_OUTPUT", state: "ON" }, "emu-led-on-0001");
    expect(again.status).toBe(200);
    const first = await prisma.deviceCommand.findFirstOrThrow({ where: { requestId: "emu-led-on-0001" } });
    expect(again.body.command.id).toBe(first.id);
    expect(await prisma.deviceCommand.count({ where: { requestId: "emu-led-on-0001" } })).toBe(1);
    await new Promise((r) => setTimeout(r, 800));
    expect(emu!.state.executed.length).toBe(before);
  });

  it("LED OFF i impuls serwa (SG90 GPIO 18): oba ACKED, serwo wraca do LOCKED", async () => {
    const off = await sendAndTrack(LED, { action: "SET_OUTPUT", state: "OFF" }, "emu-led-off-0001");
    expect(off.final.status).toBe("ACKED");
    expect(off.final.reportedState).toBe("OFF");
    const servo = await sendAndTrack(SERVO, { action: "PULSE_SERVO", durationMs: 600 }, "emu-servo-0001");
    expect(servo.final.status).toBe("ACKED");
    expect(servo.final.reportedState).toBe("UNLOCKED");
    const row = await prisma.deviceCommand.findUniqueOrThrow({ where: { id: servo.id } });
    expect(row.gpio).toBe(18);
    await waitFor("servo back LOCKED", async () => (await output("servo")).reportedState === "LOCKED");
  });

  it("błąd wykonania na urządzeniu -> FAILED z powodem, nigdy ACKED", async () => {
    emu!.failNext("READBACK_MISMATCH");
    const r = await sendAndTrack(LED, { action: "SET_OUTPUT", state: "ON" }, "emu-led-fail-0001");
    expect(r.final.status).toBe("FAILED");
    expect(r.final.reason).toBe("READBACK_MISMATCH");
    expect(r.seen).not.toContain("ACKED");
    expect(emu!.state.outputs.get("led")!.on).toBe(false);
  });

  it("automatyzacja harmonogramu 22:00 gasi LED: AutomationRun + DeviceCommand(AUTOMATION) ACKED", async () => {
    const on = await sendAndTrack(LED, { action: "SET_OUTPUT", state: "ON" }, "emu-led-on-0002");
    expect(on.final.status).toBe("ACKED");
    await emu!.heartbeatNow();
    setClock(day(0), "21:59");
    const c = await call(ctlAutomations.POST, { as: OP, body: { outputId: LED, name: "Gaś światło 22:00", kind: "SCHEDULE", timeOfDay: "22:00", baselineOnMin: 60 } });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    const automationId = c.body.automation.id as string;
    setClock(day(0), "22:00");
    // tick odpala się przy pollu urządzenia (i w schedulerze instrumentation.ts na serwerze dev)
    await runControlTick(now());
    const run = await waitFor("automation run ACKED", async () => {
      const r = await prisma.automationRun.findFirst({ where: { automationId } });
      return r?.result === "ACKED" ? r : null;
    });
    expect(run.trigger).toBe("SCHEDULE");
    const cmd = await prisma.deviceCommand.findUniqueOrThrow({ where: { id: run.commandId! } });
    expect(cmd.source).toBe("AUTOMATION");
    expect(cmd.automationId).toBe(automationId);
    expect(cmd.desiredState).toBe("OFF");
    expect(cmd.status).toBe("ACKED");
    expect(emu!.state.executed).toContain(cmd.id);
    expect(emu!.state.outputs.get("led")!.on).toBe(false);
    await waitFor("reported OFF", async () => (await output("led")).reportedState === "OFF");
    expect(await prisma.automationRun.count({ where: { automationId } })).toBe(1);

    // "Uruchom teraz" też tworzy zapis przebiegu (LED już OFF => SKIPPED lub polecenie OFF — zawsze zapisane)
    const manual = await call(ctlRun.POST, { as: OP, params: { id: automationId }, body: { requestId: "emu-run-now-0001" } });
    expect([200, 201, 202]).toContain(manual.status);
    expect(await prisma.automationRun.count({ where: { automationId } })).toBe(2);

    const energy = await call(ctlEnergy.GET, { as: OP, query: { deviceId: DEV } });
    expect(energy.status).toBe(200);
    expect(energy.body.kind).toBe("ESTIMATE");
    expect(energy.body.label).toMatch(/Szacunek/);
  });

  it("utrata łączności: emulator zatrzymany -> polecenie EXPIRED po TTL, urządzenie OFFLINE, serwo 503", async () => {
    await emu!.stop();
    const executed = emu!.state.executed.length;
    const r = await send(LED, { action: "SET_OUTPUT", state: "ON" }, "emu-led-lost-0001");
    expect(r.status).toBe(202);
    expect(r.body.command.status).toBe("REQUESTED");
    advanceTestClock(31_000);
    await runControlTick(now());
    const c = await cmdStatus(r.body.command.id);
    expect(c.status).toBe("EXPIRED");
    expect(c.reason).toBe("NOT_DELIVERED_BEFORE_TTL");
    expect((await detail()).body.device.online).toBe(false);
    const servo = await send(SERVO, { action: "PULSE_SERVO" }, "emu-servo-lost-0001");
    expect(servo.status).toBe(503);
    expect(emu!.state.executed.length).toBe(executed);
  });

  it("każde polecenie i przebieg automatyzacji jest w bazie", async () => {
    const cmds = await prisma.deviceCommand.findMany({ where: { deviceId: DEV } });
    expect(cmds.length).toBeGreaterThanOrEqual(6);
    expect(new Set(cmds.map((c) => c.status))).toEqual(new Set(["ACKED", "FAILED", "EXPIRED"]));
    // urządzenie potwierdziło każde wykonane polecenie dokładnie raz po stronie emulatora
    const acked = cmds.filter((c) => c.status === "ACKED").map((c) => c.id);
    for (const id of acked) expect(emu!.state.executed.filter((e) => e === id)).toHaveLength(1);
  });
});
