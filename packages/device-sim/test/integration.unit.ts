/** Pełny przebieg po HTTP: unlock → poll → impuls → ACK → status, na atrapie device API. */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createMockDeviceApi } from '../src/mock-server.ts';
import { createHttpTransport } from '../src/http-transport.ts';
import { MemoryStore, SmartGateDevice } from '../src/device.ts';

const TOKEN = 'test-token-not-a-secret';
let now = Date.parse('2026-12-14T17:00:00Z');
const api = createMockDeviceApi({ devices: { 'dev-pitch-01-gate': TOKEN }, ttlMs: 15_000, now: () => now });
let base = '';

before(async () => {
  await new Promise<void>((r) => api.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(api.server.address() as AddressInfo).port}`;
});
after(() => api.server.close());

const post = (path: string, body: unknown) => fetch(`${base}/api/v1${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('integracja HTTP z atrapą device API', () => {
  let pulses = 0;
  const device = new SmartGateDevice({
    deviceId: 'dev-pitch-01-gate',
    transport: createHttpTransport({ baseUrl: 'http://127.0.0.1:1', deviceId: 'dev-pitch-01-gate', token: TOKEN }),
    actuator: { pulse: async () => { pulses++; } },
    store: new MemoryStore(),
  });

  it('urządzenie offline (brak heartbeat) → 503, brak fałszywego sukcesu', async () => {
    const r = await post('/access/unlock', { bookingId: 'bk-1', deviceId: 'dev-pitch-01-gate', requestId: 'r0' });
    assert.equal(r.status, 503);
    assert.equal(((await r.json()) as any).error.code, 'DEVICE_OFFLINE');
  });

  it('pełny przebieg: heartbeat → unlock 202 PENDING → poll → ACK → ACKED; ponowienie requestId idempotentne', async () => {
    const dev = new SmartGateDevice({
      deviceId: 'dev-pitch-01-gate',
      transport: createHttpTransport({ baseUrl: base, deviceId: 'dev-pitch-01-gate', token: TOKEN }),
      actuator: { pulse: async () => { pulses++; } },
      sensor: { read: () => 'OPEN' },
      store: new MemoryStore(),
    });
    assert.equal((await dev.heartbeatOnce()).ok, true);
    const r = await post('/access/unlock', { bookingId: 'bk-1', deviceId: 'dev-pitch-01-gate', requestId: 'r1' });
    assert.equal(r.status, 202);
    const { commandId, status } = (await r.json()) as any;
    assert.equal(status, 'PENDING');
    const again = (await (await post('/access/unlock', { bookingId: 'bk-1', deviceId: 'dev-pitch-01-gate', requestId: 'r1' })).json()) as any;
    assert.equal(again.commandId, commandId);

    const out = await dev.pollOnce();
    assert.equal(out.kind, 'EXECUTED');
    assert.equal(pulses, 1);
    const st = (await (await fetch(`${base}/api/v1/access/commands/${commandId}`)).json()) as any;
    assert.equal(st.status, 'ACKED');
    assert.equal((await dev.pollOnce()).kind, 'IDLE');
    assert.ok(api.events.some((e) => e.type === 'COMMAND_ACKED' && e.detail === 'OPEN'));
  });

  it('komenda wygasa po stronie serwera, zanim urządzenie ją pobierze → brak impulsu', async () => {
    const dev = new SmartGateDevice({
      deviceId: 'dev-pitch-01-gate',
      transport: createHttpTransport({ baseUrl: base, deviceId: 'dev-pitch-01-gate', token: TOKEN }),
      actuator: { pulse: async () => { pulses++; } },
      store: new MemoryStore(),
    });
    await dev.heartbeatOnce();
    const { commandId } = (await (await post('/access/unlock', { bookingId: 'bk-1', deviceId: 'dev-pitch-01-gate', requestId: 'r2' })).json()) as any;
    now += 16_000;
    const before = pulses;
    assert.equal((await dev.pollOnce()).kind, 'IDLE');
    assert.equal(pulses, before);
    const st = (await (await fetch(`${base}/api/v1/access/commands/${commandId}`)).json()) as any;
    assert.equal(st.status, 'EXPIRED');
  });

  it('zły token → 401 i brak dostępu do komend', async () => {
    const bad = createHttpTransport({ baseUrl: base, deviceId: 'dev-pitch-01-gate', token: 'wrong' });
    await assert.rejects(bad.nextCommand(), (e: any) => e.status === 401);
  });

  it('brak sieci (nieosiągalny host) → NETWORK_ERROR, brak impulsu', async () => {
    const before = pulses;
    assert.equal((await device.pollOnce()).kind, 'NETWORK_ERROR');
    assert.equal(pulses, before);
  });

  it('HTTPS wymagany poza localhost', () => {
    assert.throws(() => createHttpTransport({ baseUrl: 'http://192.168.1.10:3000', deviceId: 'x', token: 't' }), /HTTPS/);
  });
});
