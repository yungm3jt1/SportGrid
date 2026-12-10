/**
 * SmartGate Simulator — osobny proces odpytujący device API.
 *
 * Env (sekrety tylko z env, nigdy w repo):
 *   SIM_API_BASE_URL   np. http://localhost:3000 (HTTPS wymagany poza localhost)
 *   SIM_DEVICE_ID      np. dev-pitch-01-gate
 *   SIM_DEVICE_TOKEN   token urządzenia (nie jest logowany)
 *   SIM_POLL_MS=1000  SIM_HEARTBEAT_MS=5000  SIM_STATE_FILE=.sim-state/<id>.json  SIM_SEED=1
 *   SIM_FAULTS=networkDropRate=0.2,actuatorFailureRate=0.1,processingDelayMs=0,lowBattery,duplicateDelivery,offline
 *   SIM_NO_SENSOR=1    — brak czujnika drzwi: ACK potwierdza tylko impuls
 *
 * Interaktywnie (stdin): `o` offline on/off, `b` niska bateria, `d` duplikat, `f` awaria wykonawczego, `q` wyjście.
 */
import { SmartGateDevice } from './device.ts';
import { createHttpTransport } from './http-transport.ts';
import { FileStore, NO_FAULTS, rng, SimDoor, withFaults, type Faults } from './sim-hardware.ts';

function need(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`Brak zmiennej środowiskowej ${name}. Zob. packages/device-sim/README.md`);
    process.exit(2);
  }
  return v;
}

export function parseFaults(spec: string | undefined): Faults {
  const f: Faults = { ...NO_FAULTS };
  for (const part of (spec ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const [k, v] = part.split('=') as [keyof Faults, string | undefined];
    if (!(k in f)) throw new Error(`Nieznana awaria: ${k}`);
    (f as unknown as Record<string, number | boolean>)[k] = typeof f[k] === 'boolean' ? v !== 'false' : Number(v);
  }
  return f;
}

const deviceId = need('SIM_DEVICE_ID');
const token = need('SIM_DEVICE_TOKEN');
const baseUrl = need('SIM_API_BASE_URL');
const pollMs = Number(process.env.SIM_POLL_MS ?? 1000);
const heartbeatMs = Number(process.env.SIM_HEARTBEAT_MS ?? 5000);
const faults = parseFaults(process.env.SIM_FAULTS);
const rand = rng(Number(process.env.SIM_SEED ?? 1));
const door = new SimDoor(rand, () => faults);
let battery = 87;

const log = (event: string, data?: Record<string, unknown>) =>
  console.log(JSON.stringify({ t: new Date().toISOString(), device: deviceId, event, ...data }));

const device = new SmartGateDevice({
  deviceId,
  transport: withFaults(createHttpTransport({ baseUrl, deviceId, token }), () => faults, rand),
  actuator: door,
  ...(process.env.SIM_NO_SENSOR ? {} : { sensor: door }),
  store: new FileStore(process.env.SIM_STATE_FILE ?? `.sim-state/${deviceId}.json`),
  log,
  beforeExecute: () => new Promise((r) => setTimeout(r, faults.processingDelayMs)),
  battery: () => (faults.lowBattery ? 8 : battery),
});

let backoff = pollMs;
let stopped = false;

async function pollLoop() {
  if (stopped) return;
  const out = await device.pollOnce();
  if (out.kind === 'NETWORK_ERROR') backoff = Math.min(backoff * 2, 10_000);
  else backoff = pollMs;
  if (out.kind !== 'IDLE' && out.kind !== 'NETWORK_ERROR') log('poll', { outcome: out.kind, ...('commandId' in out ? { commandId: out.commandId } : {}) });
  setTimeout(pollLoop, backoff);
}

async function heartbeatLoop() {
  if (stopped) return;
  battery = Math.max(5, Math.round((battery - 0.01) * 100) / 100);
  await device.heartbeatOnce();
  setTimeout(heartbeatLoop, heartbeatMs);
}

log('start', { baseUrl, pollMs, heartbeatMs, faults, sensor: !process.env.SIM_NO_SENSOR, mode: 'SIMULATION' });
void heartbeatLoop();
void pollLoop();

if (process.stdin.isTTY) {
  process.stdin.setRawMode(true);
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (k: string) => {
    if (k === 'q' || k === '\u0003') { stopped = true; process.exit(0); }
    if (k === 'o') faults.offline = !faults.offline;
    if (k === 'b') faults.lowBattery = !faults.lowBattery;
    if (k === 'd') faults.duplicateDelivery = !faults.duplicateDelivery;
    if (k === 'f') faults.actuatorFailureRate = faults.actuatorFailureRate > 0 ? 0 : 1;
    log('faults.changed', { faults });
  });
}
