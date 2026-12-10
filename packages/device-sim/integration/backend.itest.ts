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
