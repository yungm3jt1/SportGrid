/**
 * EMULATOR TESTOWY — nie jest fizycznym ESP32.
 *
 * Narzędzie wyłącznie do testów (e2e / vitest po HTTP / ręczne sprawdzenie backendu bez płytki).
 * Mówi dokładnie tym samym protokołem co firmware edge/esp32/sportgrid_control (PLAN §3):
 *   GET /config, POST /heartbeat (co EMU_HB_MS), GET /commands/next?v=2 (co EMU_POLL_MS), POST /commands/:id/ack.
 * Stan wyjść jest w pamięci procesu — żadna dioda ani serwo się tu nie ruszają. Przedstawia się
 * firmwareVersion "emu-…", więc panel pokazuje odznakę „EMULATOR”, a nie „ESP32”.
 *
 * Uruchomienie:
 *   EMU_DEVICE_ID=dev-esp32-hall-01 EMU_DEVICE_TOKEN=<token> npm run esp32:emu
 * Zmienne: EMU_BASE_URL (http://localhost:3100), EMU_DEVICE_ID, EMU_DEVICE_TOKEN, EMU_POLL_MS=1000,
 *   EMU_HB_MS=5000, EMU_FAIL_NEXT (np. READBACK_MISMATCH — następna komenda kończy się FAILURE), EMU_FIRMWARE=emu-1.0.0.
 * Programowo: `startEmulator(opts)` → `{ stop(), state, failNext(reason) }`.
 */
import { pathToFileURL } from "node:url";

export const EMULATOR_BANNER = "EMULATOR TESTOWY — nie jest fizycznym ESP32";

export type EmuOutputKind = "LIGHT" | "SERVO_ACCESS";
export type EmuOutput = {
  key: string;
  kind: EmuOutputKind;
  gpio: number;
  activeHigh: boolean;
  closedDeg: number;
  openDeg: number;
  pulseMs: number;
  sensorGpio: number | null;
  /** LIGHT: logiczny stan wyjścia; SERVO: czy impuls trwa */
  on: boolean;
  servoTimer?: ReturnType<typeof setTimeout>;
};

export type EmuAck = { id: string; result: "SUCCESS" | "FAILURE"; reason?: string; httpStatus: number; serverStatus?: string };

export type EmulatorOptions = {
  baseUrl?: string;
  deviceId: string;
  deviceToken: string;
  pollMs?: number;
  heartbeatMs?: number;
  firmwareVersion?: string;
  /** kod błędu, którym zakończy się NASTĘPNA komenda (jednorazowo) */
  failNext?: string | null;
  log?: (line: string) => void;
};

export type EmulatorState = {
  outputs: Map<string, EmuOutput>;
  configVersion: string | null;
  expectedConfigVersion: string | null;
  configError: string | null;
  heartbeats: number;
  polls: number;
  /** ID komend faktycznie wykonanych (bez duplikatów) */
  executed: string[];
  acks: EmuAck[];
  lastError: string | null;
  running: boolean;
};

export type EmulatorHandle = {
  state: EmulatorState;
  stop: () => Promise<void>;
  failNext: (reason: string | null) => void;
  /** wymusza natychmiastowy heartbeat (np. w teście po zmianie stanu) */
  heartbeatNow: () => Promise<void>;
};

type AckBody = {
  result: "SUCCESS" | "FAILURE";
  reason?: string;
  output?: { key: string; state: string; level: 0 | 1 | null };
};

type RawOutput = {
  key: string;
  kind: EmuOutputKind;
  gpio: number;
  activeHigh?: boolean;
  closedDeg?: number;
  openDeg?: number;
  pulseMs?: number;
  sensorGpio?: number | null;
  enabled?: boolean;
};

/** Luźny kształt odpowiedzi serwera — emulator czyta tylko potrzebne pola. */
type WireJson = {
  configVersion?: unknown;
  outputs?: RawOutput[];
  status?: string;
  error?: { code?: string };
  command?: CommandWire | null;
  serverNow?: string;
} | null;

type CommandWire = {
  id: string;
  type: string;
  expiresAt: string;
  output?: string;
  gpio?: number;
  state?: "ON" | "OFF";
  durationMs?: number;
  openDeg?: number;
  closedDeg?: number;
};

// Te same limity co w firmware (control_logic.h), żeby emulator nie był „łagodniejszy” od płytki.
const TTL_MIN_MS = 500;
const TTL_MAX_MS = 60_000;
const SERVO_MAX_PULSE_MS = 10_000;
const SERVO_MIN_PULSE_MS = 500;
const RING_SIZE = 16;
const HTTP_TIMEOUT_MS = 4000;

const DEFAULT_OUTPUTS: EmuOutput[] = [
  { key: "led", kind: "LIGHT", gpio: 4, activeHigh: true, closedDeg: 0, openDeg: 90, pulseMs: 3000, sensorGpio: null, on: false },
  { key: "servo", kind: "SERVO_ACCESS", gpio: 18, activeHigh: true, closedDeg: 0, openDeg: 90, pulseMs: 3000, sensorGpio: null, on: false },
];

function levelOf(o: EmuOutput): 0 | 1 | null {
  if (o.kind !== "LIGHT") return null;
  return o.on === o.activeHigh ? 1 : 0;
}
function stateOf(o: EmuOutput): string {
  if (o.kind === "LIGHT") return o.on ? "ON" : "OFF";
  return o.on ? "UNLOCKED" : "LOCKED";
}

export function startEmulator(opts: EmulatorOptions): EmulatorHandle {
  const baseUrl = (opts.baseUrl ?? "http://localhost:3100").replace(/\/+$/, "");
  const pollMs = opts.pollMs ?? 1000;
  const hbMs = opts.heartbeatMs ?? 5000;
  const firmwareVersion = opts.firmwareVersion ?? "emu-1.0.0";
  const log = opts.log ?? ((line: string) => console.log(line));
  const startedAt = Date.now();
  let failNext: string | null = opts.failNext ?? null;

  const state: EmulatorState = {
    outputs: new Map(DEFAULT_OUTPUTS.map((o) => [o.key, { ...o }])),
    configVersion: null,
    expectedConfigVersion: null,
    configError: null,
    heartbeats: 0,
    polls: 0,
    executed: [],
    acks: [],
    lastError: null,
    running: true,
  };
  // pierścień deduplikacji: id → zapisany wynik (jak NVS w firmware)
  const ring = new Map<string, AckBody>();
  let pendingAck: { id: string; body: AckBody } | null = null;
  let needConfig = true;
  let pollBackoff = pollMs;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let hbTimer: ReturnType<typeof setInterval> | null = null;
  let inFlight: Promise<unknown> = Promise.resolve();

  async function http(method: "GET" | "POST", path: string, body?: unknown): Promise<{ status: number; json: WireJson }> {
    const res = await fetch(`${baseUrl}/api/v1/devices/${encodeURIComponent(opts.deviceId)}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${opts.deviceToken}`,
        accept: "application/json",
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });
    const text = await res.text();
    let json: WireJson = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (res.status === 401) log("[emu][http] 401 — zły token urządzenia");
    if (res.status === 403) log("[emu][http] 403 — token należy do innego urządzenia");
    return { status: res.status, json };
  }

  function noteConfigVersion(json: WireJson) {
    const v = typeof json?.configVersion === "string" ? json.configVersion : null;
    if (!v) return;
    state.expectedConfigVersion = v;
    if (v !== state.configVersion) needConfig = true;
  }

  async function fetchConfig() {
    const { status, json } = await http("GET", "/config");
    if (status !== 200 || !json || !Array.isArray(json.outputs)) {
      log(`[emu][cfg] GET /config http=${status} — zostaje bieżąca konfiguracja`);
      return;
    }
    needConfig = false;
    const next = new Map<string, EmuOutput>();
    for (const raw of json.outputs) {
      if (raw.enabled === false) continue;
      const prev = state.outputs.get(raw.key);
      next.set(raw.key, {
        key: raw.key,
        kind: raw.kind,
        gpio: raw.gpio,
        activeHigh: raw.activeHigh ?? true,
        closedDeg: raw.closedDeg ?? 0,
        openDeg: raw.openDeg ?? 90,
        pulseMs: raw.pulseMs ?? 3000,
        sensorGpio: raw.sensorGpio ?? null,
        // jak firmware: światło na tym samym pinie zachowuje stan
        on: prev && prev.kind === "LIGHT" && prev.gpio === raw.gpio ? prev.on : false,
      });
    }
    for (const o of state.outputs.values()) if (o.servoTimer) clearTimeout(o.servoTimer);
    state.outputs = next;
    state.configVersion = typeof json.configVersion === "string" ? json.configVersion : null;
    state.configError = null;
    log(`[emu][cfg] applied ${state.configVersion} ${[...next.values()].map((o) => `${o.key}=${o.gpio}`).join(" ")}`);
  }

  async function heartbeat() {
    const outputs = [...state.outputs.values()].map((o) => ({ key: o.key, gpio: o.gpio, state: stateOf(o), level: levelOf(o), sensorState: null }));
    const { status, json } = await http("POST", "/heartbeat", {
      doorState: "UNKNOWN",
      firmwareVersion,
      protocolVersion: 2,
      ...(state.configVersion ? { configVersion: state.configVersion } : {}),
      configError: state.configError,
      uptimeS: Math.floor((Date.now() - startedAt) / 1000),
      rssi: -50,
      ip: "127.0.0.1",
      freeHeap: 200000,
      outputs,
    });
    state.heartbeats++;
    log(`[emu][hb] ${status} ${outputs.map((o) => `${o.key}=${o.state}`).join(" ")}`);
    if (status === 200) noteConfigVersion(json);
  }

  async function sendAck(id: string, body: AckBody): Promise<boolean> {
    const { status, json } = await http("POST", `/commands/${encodeURIComponent(id)}/ack`, body);
    const serverStatus = json?.status ?? json?.error?.code;
    state.acks.push({ id, result: body.result, reason: body.reason, httpStatus: status, serverStatus });
    log(`[emu][ack] id=${id} ${body.result}${body.reason ? " " + body.reason : ""} ${status} status=${serverStatus ?? "?"}`);
    return (status >= 200 && status < 300) || (status >= 400 && status < 500 && status !== 429);
  }

  async function finish(id: string, body: AckBody) {
    ring.set(id, body);
    while (ring.size > RING_SIZE) ring.delete(ring.keys().next().value as string);
    pendingAck = { id, body };
    if (await sendAck(id, body)) pendingAck = null;
  }

  function execute(cmd: CommandWire): AckBody {
    const fail = (reason: string, output?: AckBody["output"]): AckBody => ({ result: "FAILURE", reason, ...(output ? { output } : {}) });
    if (cmd.type !== "SET_OUTPUT" && cmd.type !== "PULSE_SERVO") return fail("UNSUPPORTED_COMMAND");
    const o = cmd.output ? state.outputs.get(cmd.output) : undefined;
    if (!o) return fail("UNKNOWN_OUTPUT");
    if (cmd.gpio !== o.gpio) {
      needConfig = true;
      return fail("CONFIG_MISMATCH");
    }
    if (failNext) {
      const reason = failNext;
      failNext = null;
      log(`[emu][cmd] id=${cmd.id} wymuszona awaria: ${reason}`);
      return fail(reason, { key: o.key, state: stateOf(o), level: levelOf(o) });
    }
    if (cmd.type === "SET_OUTPUT") {
      if (o.kind !== "LIGHT") return fail("UNSUPPORTED_COMMAND");
      if (cmd.state !== "ON" && cmd.state !== "OFF") return fail("UNSUPPORTED_COMMAND");
      o.on = cmd.state === "ON";
      return { result: "SUCCESS", output: { key: o.key, state: stateOf(o), level: levelOf(o) } };
    }
    if (o.kind !== "SERVO_ACCESS") return fail("UNSUPPORTED_COMMAND");
    const dur = Math.min(SERVO_MAX_PULSE_MS, Math.max(SERVO_MIN_PULSE_MS, cmd.durationMs ?? o.pulseMs));
    o.on = true;
    if (o.servoTimer) clearTimeout(o.servoTimer);
    o.servoTimer = setTimeout(() => {
      o.on = false;
      log(`[emu][servo] returned closed (${o.key})`);
      if (state.running) void heartbeat().catch(() => undefined);
    }, dur);
    return { result: "SUCCESS", output: { key: o.key, state: "UNLOCKED", level: null } };
  }

  async function pollOnce(): Promise<boolean> {
    if (pendingAck) {
      if (!(await sendAck(pendingAck.id, pendingAck.body))) return false;
      pendingAck = null;
    }
    if (needConfig) await fetchConfig();
    const sentAt = Date.now();
    const { status, json } = await http("GET", "/commands/next?v=2");
    state.polls++;
    if (status !== 200 || !json) {
      log(`[emu][poll] http=${status} — backoff`);
      return false;
    }
    noteConfigVersion(json);
    const cmd = json.command ?? null;
    if (!cmd) return true;
    if (typeof cmd.id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(cmd.id)) {
      log("[emu][poll] nieprawidłowe id komendy — zignorowano");
      return false;
    }
    const stored = ring.get(cmd.id);
    if (stored) {
      log(`[emu][cmd] id=${cmd.id} duplicate — re-ACK only (no execution)`);
      pendingAck = { id: cmd.id, body: stored };
      if (await sendAck(cmd.id, stored)) pendingAck = null;
      return true;
    }
    log(`[emu][cmd] id=${cmd.id} ${cmd.type} ${cmd.output ?? "?"}${cmd.state ? "->" + cmd.state : ""} gpio=${cmd.gpio ?? "?"}`);
    const remaining = Date.parse(cmd.expiresAt) - Date.parse(json.serverNow ?? "");
    if (!Number.isFinite(remaining) || remaining < TTL_MIN_MS || remaining > TTL_MAX_MS || Date.now() + TTL_MIN_MS >= sentAt + remaining) {
      await finish(cmd.id, { result: "FAILURE", reason: "TTL_EXPIRED_ON_DEVICE" });
      return true;
    }
    const body = execute(cmd);
    state.executed.push(cmd.id);
    await finish(cmd.id, body);
    await heartbeat().catch(() => undefined);
    return true;
  }

  function schedulePoll() {
    if (!state.running) return;
    pollTimer = setTimeout(() => {
      inFlight = pollOnce()
        .catch((e) => {
          state.lastError = String(e?.message ?? e);
          log(`[emu][poll] błąd sieci: ${state.lastError}`);
          return false;
        })
        .then((ok) => {
          pollBackoff = ok ? pollMs : Math.min(10_000, Math.max(pollMs, pollBackoff * 2));
          schedulePoll();
        });
    }, pollBackoff);
  }

  log(`[emu] ${EMULATOR_BANNER} — device=${opts.deviceId} backend=${baseUrl} fw=${firmwareVersion}`);
  inFlight = fetchConfig()
    .then(heartbeat)
    .catch((e) => {
      state.lastError = String(e?.message ?? e);
      log(`[emu] start: ${state.lastError}`);
    })
    .finally(() => {
      hbTimer = setInterval(() => void heartbeat().catch((e) => (state.lastError = String(e?.message ?? e))), hbMs);
      schedulePoll();
    });

  return {
    state,
    failNext: (reason) => {
      failNext = reason;
    },
    heartbeatNow: () => heartbeat(),
    stop: async () => {
      state.running = false;
      if (pollTimer) clearTimeout(pollTimer);
      if (hbTimer) clearInterval(hbTimer);
      for (const o of state.outputs.values()) if (o.servoTimer) clearTimeout(o.servoTimer);
      await inFlight.catch(() => undefined);
      log("[emu] zatrzymany (urządzenie przestaje odpowiadać — jak odłączona płytka)");
    },
  };
}

// ---------- CLI: npm run esp32:emu ----------
const isMain = (() => {
  try {
    return !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
  } catch {
    return false;
  }
})();

if (isMain) {
  const deviceId = process.env.EMU_DEVICE_ID;
  const deviceToken = process.env.EMU_DEVICE_TOKEN;
  if (!deviceId || !deviceToken) {
    console.error("Ustaw EMU_DEVICE_ID i EMU_DEVICE_TOKEN (token z formularza „Zarejestruj ESP32”).");
    process.exit(2);
  }
  console.log(`*** ${EMULATOR_BANNER} ***`);
  const emu = startEmulator({
    baseUrl: process.env.EMU_BASE_URL ?? "http://localhost:3100",
    deviceId,
    deviceToken,
    pollMs: Number(process.env.EMU_POLL_MS ?? 1000),
    heartbeatMs: Number(process.env.EMU_HB_MS ?? 5000),
    firmwareVersion: process.env.EMU_FIRMWARE ?? "emu-1.0.0",
    failNext: process.env.EMU_FAIL_NEXT || null,
  });
  const shutdown = () => void emu.stop().then(() => process.exit(0));
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
