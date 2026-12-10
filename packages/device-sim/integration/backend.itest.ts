/**
 * SmartGate (prawdziwy symulator: SmartGateDevice + createHttpTransport) × PRAWDZIWY backend Agenta 2:
 * handlery tras Next.js wystawione przez mały most HTTP, PostgreSQL, kontrolowany zegar serwera.
 * Scenariusz B (kontrakt §7) + awarie z planu testu fizycznego (§9.3).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { advanceTestClock } from '@/server/clock';
import { resetRateLimits } from '@/server/auth';
import * as hold from '@/app/api/v1/bookings/hold/route';
import * as pay from '@/app/api/v1/bookings/[id]/pay/route';
import * as cancel from '@/app/api/v1/bookings/[id]/cancel/route';
import * as unlock from '@/app/api/v1/access/unlock/route';
import * as commandStatus from '@/app/api/v1/access/commands/[id]/route';
import * as next from '@/app/api/v1/devices/[id]/commands/next/route';
import * as ack from '@/app/api/v1/devices/[id]/commands/[commandId]/ack/route';
import * as heartbeat from '@/app/api/v1/devices/[id]/heartbeat/route';
import * as countEvents from '@/app/api/v1/devices/[id]/count-events/route';
import * as meta from '@/app/api/v1/meta/route';
import * as demoLogin from '@/app/api/v1/auth/demo-login/route';
import * as devicesList from '@/app/api/v1/devices/route';
import { prisma } from '@/server/db';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { call, day, DEVICE_TOKENS, freeSlot, seedTestDb, setClock, setClockAt } from '../../../tests/helpers';
import { MemoryStore, SmartGateDevice, type DeviceStore } from '../src/device.ts';
import { createHttpTransport } from '../src/http-transport.ts';
import { FileStore } from '../src/sim-hardware.ts';
import type { DeviceTransport } from '../src/types.ts';

const DEV = 'dev-hall-01-entrance';
const TOKEN = DEVICE_TOKENS[DEV];

// --- most HTTP: prawdziwe handlery tras backendu na prawdziwym gnieździe ---
type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
const ROUTES: { method: string; re: RegExp; handler: Handler; keys: string[] }[] = [
  { method: 'GET', re: /^\/api\/v1\/devices\/([^/]+)\/commands\/next$/, handler: next.GET as Handler, keys: ['id'] },
  { method: 'POST', re: /^\/api\/v1\/devices\/([^/]+)\/commands\/([^/]+)\/ack$/, handler: ack.POST as Handler, keys: ['id', 'commandId'] },
  { method: 'POST', re: /^\/api\/v1\/devices\/([^/]+)\/heartbeat$/, handler: heartbeat.POST as Handler, keys: ['id'] },
  { method: 'POST', re: /^\/api\/v1\/devices\/([^/]+)\/count-events$/, handler: countEvents.POST as Handler, keys: ['id'] },
  // trasy używane przez scripts/hw-validate.ts (walidacja sprzętu) — tu z symulatorem w roli płytki
  { method: 'GET', re: /^\/api\/v1\/meta$/, handler: meta.GET as Handler, keys: [] },
  { method: 'POST', re: /^\/api\/v1\/auth\/demo-login$/, handler: demoLogin.POST as Handler, keys: [] },
  { method: 'GET', re: /^\/api\/v1\/devices$/, handler: devicesList.GET as Handler, keys: [] },
  { method: 'POST', re: /^\/api\/v1\/access\/unlock$/, handler: unlock.POST as Handler, keys: [] },
  { method: 'GET', re: /^\/api\/v1\/access\/commands\/([^/]+)$/, handler: commandStatus.GET as Handler, keys: ['id'] },
];
let server: Server;
let base = '';

beforeAll(async () => {
  await seedTestDb();
  server = createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://bridge').pathname;
    const route = ROUTES.find((r) => r.method === req.method && r.re.test(path));
    if (!route) {
      res.writeHead(404).end();
      return;
    }
    let body = '';
    for await (const c of req) body += c;
    const m = route.re.exec(path)!;
    const params = Object.fromEntries(route.keys.map((k, i) => [k, decodeURIComponent(m[i + 1]!)]));
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const out = await route.handler(new Request(`http://bridge${req.url}`, { method: req.method!, headers, ...(req.method === 'GET' ? {} : { body }) }), { params: Promise.resolve(params) });
    res.writeHead(out.status, { 'content-type': out.headers.get('content-type') ?? 'application/json' });
    res.end(await out.text());
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server?.close());
beforeEach(() => resetRateLimits());

// --- pomocniki ---
async function bookHall01(date: string) {
  setClock(day(0), '10:00');
  const slot = await freeSlot('hall-01', date, '15:00', 10);
  const h = await call(hold.POST, { as: 'res-002', body: { resourceId: slot.resourceId, startAt: slot.startAt, endAt: slot.endAt, partySize: 10, groupId: 'grp-01' } });
  expect(h.status).toBe(201);
  const p = await call(pay.POST, { as: 'res-002', params: { id: h.body.booking.id }, body: { mockPaymentResult: 'SUCCESS', requestId: `itest-${h.body.booking.id}` } });
  expect(p.status).toBe(200);
  return { id: h.body.booking.id as string, slot };
}

function mkDevice(opts: { store?: DeviceStore; transport?: DeviceTransport; pulses?: { n: number } } = {}) {
  const pulses = opts.pulses ?? { n: 0 };
  const device = new SmartGateDevice({
    deviceId: DEV,
    transport: opts.transport ?? createHttpTransport({ baseUrl: base, deviceId: DEV, token: TOKEN }),
    actuator: { pulse: async () => { pulses.n++; } },
    sensor: { read: () => 'OPEN' },
    store: opts.store ?? new MemoryStore(),
  });
  return { device, pulses };
}

const unlockReq = (bookingId: string, requestId: string, as = 'res-002') => call(unlock.POST, { as, body: { bookingId, deviceId: DEV, requestId } });
const statusOf = (id: string) => call(commandStatus.GET, { as: 'res-002', params: { id } });

describe('symulator SmartGate × backend (HTTP_POLL)', () => {
  let booking: Awaited<ReturnType<typeof bookHall01>>;
  beforeAll(async () => {
    booking = await bookHall01(day(2));
  });
  const inSlot = () => setClockAt(new Date(Date.parse(booking.slot.startAt) + 5 * 60_000));

  it('aktywna rezerwacja: heartbeat → unlock 202 → poll → jeden impuls → ACK → ACKED; duplikat bez impulsu', async () => {
    inSlot();
    const { device, pulses } = mkDevice();
    expect((await device.heartbeatOnce()).ok).toBe(true);
    const u = await unlockReq(booking.id, 'itest-b-1');
    expect(u.status).toBe(202);
    expect(u.body.status).toBe('PENDING');
    const out = await device.pollOnce();
    expect(out.kind).toBe('EXECUTED');
    expect(pulses.n).toBe(1);
    const st = await statusOf(u.body.commandId);
    expect(st.body.status).toBe('ACKED');
    // drugi poll: brak komendy; powtórzony unlock z tym samym requestId nie tworzy nowej komendy
    expect((await device.pollOnce()).kind).toBe('IDLE');
    const again = await unlockReq(booking.id, 'itest-b-1');
    expect(again.body.commandId).toBe(u.body.commandId);
    expect((await device.pollOnce()).kind).toBe('IDLE');
    expect(pulses.n).toBe(1);
  });

  it('komenda wygasła zanim urządzenie ją pobrało → brak impulsu', async () => {
    inSlot();
    const { device, pulses } = mkDevice();
    await device.heartbeatOnce();
    const u = await unlockReq(booking.id, 'itest-b-expired');
    expect(u.status).toBe(202);
    advanceTestClock(20_000); // TTL 15 s
    const out = await device.pollOnce();
    expect(['IDLE', 'REJECTED']).toContain(out.kind);
    expect(pulses.n).toBe(0);
    expect(['EXPIRED', 'FAILED']).toContain((await statusOf(u.body.commandId)).body.status);
  });

  it('zgubiony ACK + restart urządzenia: brak drugiego impulsu, zaległy ACK dosłany', async () => {
    inSlot();
    const dir = mkdtempSync(join(tmpdir(), 'sg-itest-'));
    try {
      const statePath = join(dir, 'state.json');
      const real = createHttpTransport({ baseUrl: base, deviceId: DEV, token: TOKEN });
      let dropAck = true;
      const lossy: DeviceTransport = {
        ...real,
        nextCommand: real.nextCommand,
        heartbeat: real.heartbeat,
        ack: async (id, body) => {
          if (dropAck) { dropAck = false; throw new (await import('../src/types.ts')).NetworkError('drop'); }
          return real.ack(id, body);
        },
      };
      const pulses = { n: 0 };
      const first = mkDevice({ store: new FileStore(statePath), transport: lossy, pulses });
      await first.device.heartbeatOnce();
      const u = await unlockReq(booking.id, 'itest-b-lost-ack');
      const out = await first.device.pollOnce();
      expect(out.kind).toBe('EXECUTED');
      expect((out as { ackDelivered: boolean }).ackDelivered).toBe(false);
      expect(pulses.n).toBe(1);
      // „restart”: nowa instancja z tym samym trwałym stanem
      const second = mkDevice({ store: new FileStore(statePath), pulses });
      const after = await second.device.pollOnce();
      expect(['IDLE', 'DUPLICATE']).toContain(after.kind);
      expect(pulses.n).toBe(1);
      expect((await statusOf(u.body.commandId)).body.status).toBe('ACKED');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('utrata sieci: brak impulsu; po przywróceniu sieci wygasła komenda nie wykonuje się', async () => {
    inSlot();
    const { device: online } = mkDevice();
    await online.heartbeatOnce();
    const u = await unlockReq(booking.id, 'itest-b-netloss');
    const offline = mkDevice({ transport: createHttpTransport({ baseUrl: 'http://127.0.0.1:9', deviceId: DEV, token: TOKEN, timeoutMs: 500 }) });
    expect((await offline.device.pollOnce()).kind).toBe('NETWORK_ERROR');
    advanceTestClock(20_000);
    const back = mkDevice({ pulses: offline.pulses });
    expect(['IDLE', 'REJECTED']).toContain((await back.device.pollOnce()).kind);
    expect(offline.pulses.n).toBe(0);
    expect(['EXPIRED', 'FAILED']).toContain((await statusOf(u.body.commandId)).body.status);
  });

  it('nieuprawniony użytkownik nie wywoła komendy', async () => {
    inSlot();
    const r = await unlockReq(booking.id, 'itest-b-intruder', 'res-001');
    expect([403, 404]).toContain(r.status);
    const { device, pulses } = mkDevice();
    expect((await device.pollOnce()).kind).toBe('IDLE');
    expect(pulses.n).toBe(0);
  });

  it('urządzenie offline (brak heartbeat) → unlock 503, brak fałszywego sukcesu', async () => {
    inSlot();
    advanceTestClock(120_000); // > DEVICE_OFFLINE_AFTER_MS bez heartbeat
    const r = await unlockReq(booking.id, 'itest-b-offline');
    expect(r.status).toBe(503);
  });

  it('anulowanie rezerwacji przed wykonaniem → komenda nie trafia do urządzenia', async () => {
    const b2 = await bookHall01(day(3));
    setClockAt(new Date(Date.parse(b2.slot.startAt) + 5 * 60_000));
    const { device, pulses } = mkDevice();
    await device.heartbeatOnce();
    const u = await unlockReq(b2.id, 'itest-b-cancel');
    expect(u.status).toBe(202);
    const c = await call(cancel.POST, { as: 'res-002', params: { id: b2.id }, body: { reason: 'test' } });
    expect(c.status).toBe(200);
    expect((await device.pollOnce()).kind).toBe('IDLE');
    expect(pulses.n).toBe(0);
    expect((await statusOf(u.body.commandId)).body.status).toBe('FAILED');
  });
});

describe('licznik OpenCV (edge/vision, Python) × backend count-events', () => {
  const COUNTER = 'dev-pool-01-counter';
  const visionDir = path.resolve(__dirname, '../../../edge/vision');
  // Asynchronicznie: most HTTP działa w tym samym procesie, więc nie wolno blokować pętli zdarzeń (spawnSync).
  const python = (args: string[], token: string) =>
    new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve, reject) => {
      const child = spawn('python', ['-m', 'sportgrid_counter', ...args], {
        cwd: visionDir,
        env: { ...process.env, COUNTER_API_BASE_URL: base, COUNTER_DEVICE_ID: COUNTER, COUNTER_DEVICE_TOKEN: token },
      });
      let stdout = '';
      let stderr = '';
      child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
      child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
      const timer = setTimeout(() => child.kill(), 60_000);
      child.on('error', reject);
      child.on('close', (status) => {
        clearTimeout(timer);
        resolve({ status, stdout, stderr });
      });
    });
  const runReplay = (scenario: string, spool: string) => python(['replay', '--scenario', scenario, '--send', '--spool', spool], DEVICE_TOKENS[COUNTER]);

  it('prawdziwy moduł Python wysyła anonimowe zdarzenia; backend je przyjmuje; niska pewność → ostrzeżenie dla operatora', async () => {
    setClockAt(new Date()); // observedAt (czas ścienny) musi mieścić się w ±24 h zegara serwera
    const dir = mkdtempSync(join(tmpdir(), 'sg-vision-'));
    try {
      const before = await prisma.countEvent.count({ where: { deviceId: COUNTER } });
      const warnBefore = await prisma.event.count({ where: { deviceId: COUNTER, type: 'COUNT_LOW_CONFIDENCE' } });
      const r1 = await runReplay('two_people_together', join(dir, 'a.jsonl'));
      expect(r1.status, r1.stderr).toBe(0);
      const r2 = await runReplay('low_confidence_walk_in', join(dir, 'b.jsonl'));
      expect(r2.status, r2.stderr).toBe(0);
      const r3 = await runReplay('queue_sideways_exit', join(dir, 'c.jsonl')); // brak zliczenia → nic nie wysłane
      expect(r3.status, r3.stderr).toBe(0);
      expect(await prisma.countEvent.count({ where: { deviceId: COUNTER } })).toBe(before + 3);
      expect(await prisma.event.count({ where: { deviceId: COUNTER, type: 'COUNT_LOW_CONFIDENCE' } })).toBe(warnBefore + 1);
      const flushes = (r1.stdout + r2.stdout).split(/\r?\n/).filter((l) => l.includes('"flush"')).map((l) => JSON.parse(l));
      expect(flushes.every((f) => f.pending === 0 && f.rejected === 0)).toBe(true);
      expect(r1.stdout + r2.stdout).not.toContain(DEVICE_TOKENS[COUNTER]); // token nie trafia do logów
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('zły token: zdarzenia odrzucone (401), nic nie zapisane', async () => {
    setClockAt(new Date());
    const dir = mkdtempSync(join(tmpdir(), 'sg-vision-'));
    try {
      const before = await prisma.countEvent.count();
      const r = await python(['replay', '--scenario', 'walk_in', '--send', '--spool', join(dir, 's.jsonl')], 'wrong-token-000000');
      expect(r.status, r.stderr).toBe(0);
      expect(await prisma.countEvent.count()).toBe(before);
      expect(r.stdout).toContain('"rejected": 1');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('scripts/hw-validate.ts — próba na sucho (symulator w roli płytki ESP32)', () => {
  it('skrypt walidacji sprzętu przechodzi kroki automatyczne; kroki wzrokowe = NOT_CONFIRMED (nie PASS)', async () => {
    const b = await bookHall01(day(4));
    setClockAt(new Date(Date.parse(b.slot.startAt) + 5 * 60_000));
    const { device, pulses } = mkDevice();
    await device.heartbeatOnce();
    let running = true;
    const loop = (async () => {
      let n = 0;
      while (running) {
        await device.pollOnce();
        if (++n % 10 === 0) await device.heartbeatOnce();
        await new Promise((r) => setTimeout(r, 100));
      }
    })();
    const dir = mkdtempSync(join(tmpdir(), 'sg-hw-'));
    try {
      const outFile = join(dir, 'hw.json');
      const r = await new Promise<{ code: number | null; stdout: string }>((resolve) => {
        const child = spawn(process.execPath, ['scripts/hw-validate.ts', '--base', base, '--device', DEV, '--user', 'res-002', '--booking', b.id, '--yes', '--out', outFile], {
          cwd: path.resolve(__dirname, '..'),
        });
        let stdout = '';
        child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
        child.stderr.setEncoding('utf8').on('data', (d) => (stdout += d));
        child.on('close', (code) => resolve({ code, stdout }));
      });
      expect(r.code, r.stdout).toBe(0);
      const rep = JSON.parse((await import('node:fs')).readFileSync(outFile, 'utf8'));
      const st = Object.fromEntries(rep.results.map((x: any) => [x.id, x.status]));
      expect(st).toMatchObject({ H1: 'PASS', H2: 'PASS', H3: 'PASS', H4: 'PASS', H3v: 'NOT_CONFIRMED', H4v: 'NOT_CONFIRMED', H5: 'SKIPPED', H6: 'SKIPPED', H7: 'SKIPPED' });
      expect(pulses.n).toBe(1); // jedna komenda, ponowienie requestId bez drugiego impulsu
      expect(r.stdout).not.toContain(DEVICE_TOKENS[DEV]);
    } finally {
      running = false;
      await loop;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
