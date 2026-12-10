import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MemoryStore, SmartGateDevice, type Actuator } from '../src/device.ts';
import { FileStore, NO_FAULTS, rng, withFaults, type Faults } from '../src/sim-hardware.ts';
import { ApiError, NetworkError, type AckBody, type DeviceTransport, type NextCommandResponse } from '../src/types.ts';

/** Kontrolowany zegar serwera + monotoniczny zegar urządzenia. */
class Clock {
  server = Date.parse('2026-12-14T17:00:00Z');
  mono = 1000;
  advance(ms: number) { this.server += ms; this.mono += ms; }
}

class FakeApi implements DeviceTransport {
  queue: { id: string; type: string; expiresAt: number }[] = [];
  acks: { id: string; body: AckBody }[] = [];
  failNext = 0;
  failAck = 0;
  ackStatus: number | null = null;
  constructor(readonlyClock: Clock) { this.clock = readonlyClock; }
  clock: Clock;
  issue(id: string, ttlMs = 15_000, type = 'UNLOCK') { this.queue.push({ id, type, expiresAt: this.clock.server + ttlMs }); }
  async nextCommand(): Promise<NextCommandResponse> {
    if (this.failNext > 0) { this.failNext--; throw new NetworkError('drop'); }
    const c = this.queue[0];
    return { command: c ? { id: c.id, type: c.type, expiresAt: new Date(c.expiresAt).toISOString() } : null, serverNow: new Date(this.clock.server).toISOString() };
  }
  async ack(id: string, body: AckBody) {
    if (this.failAck > 0) { this.failAck--; throw new NetworkError('drop'); }
    if (this.ackStatus) throw new ApiError(this.ackStatus, 'X', 'x');
    this.acks.push({ id, body });
    this.queue = this.queue.filter((c) => c.id !== id);
    return { status: body.result === 'SUCCESS' ? ('ACKED' as const) : ('FAILED' as const) };
  }
  async heartbeat() { return { serverNow: new Date(this.clock.server).toISOString() }; }
}

class CountingActuator implements Actuator {
  pulses = 0;
  fail = false;
  async pulse() { if (this.fail) throw new Error('x'); this.pulses++; }
}

let clock: Clock;
let api: FakeApi;
let act: CountingActuator;
const mk = (extra: Partial<ConstructorParameters<typeof SmartGateDevice>[0]> = {}) =>
  new SmartGateDevice({ deviceId: 'dev-1', transport: api, actuator: act, store: new MemoryStore(), monoNow: () => clock.mono, ...extra });

beforeEach(() => {
  clock = new Clock();
  api = new FakeApi(clock);
  act = new CountingActuator();
});

describe('SmartGate — komendy', () => {
  it('ważna komenda → jeden impuls i ACK SUCCESS (bez czujnika: bez doorState)', async () => {
    const d = mk();
    api.issue('c1');
    const out = await d.pollOnce();
    assert.equal(out.kind, 'EXECUTED');
    assert.equal(act.pulses, 1);
    assert.deepEqual(api.acks, [{ id: 'c1', body: { result: 'SUCCESS' } }]);
  });

  it('z czujnikiem ACK zawiera stan drzwi (oddzielnie od impulsu)', async () => {
    const d = mk({ sensor: { read: () => 'OPEN' } });
    api.issue('c1');
    await d.pollOnce();
    assert.deepEqual(api.acks[0]!.body, { result: 'SUCCESS', doorState: 'OPEN' });
  });

  it('brak komend → IDLE, bez impulsu', async () => {
    assert.equal((await mk().pollOnce()).kind, 'IDLE');
    assert.equal(act.pulses, 0);
  });

  it('komenda wygasła wg zegara serwera → brak impulsu, ACK FAILURE EXPIRED', async () => {
    const d = mk();
    api.issue('c1', 5000);
    clock.server += 6000; // zegar serwera poszedł dalej, lokalny nie ma znaczenia
    const out = await d.pollOnce();
    assert.equal(out.kind, 'REJECTED');
    assert.equal(act.pulses, 0);
    assert.equal(api.acks[0]!.body.reason, 'EXPIRED');
  });

  it('opóźnienie przetwarzania przekraczające TTL → brak impulsu', async () => {
    const d = mk({ beforeExecute: async () => clock.advance(15_000) });
    api.issue('c1', 15_000);
    const out = await d.pollOnce();
    assert.equal(out.kind, 'REJECTED');
    assert.equal(act.pulses, 0);
  });

  it('nadmiernie długi TTL i nieznany typ komendy są odrzucane', async () => {
    const d = mk();
    api.issue('long', 10 * 60_000);
    assert.equal((await d.pollOnce()).kind, 'REJECTED');
    api.issue('weird', 10_000, 'OPEN_FOREVER');
    assert.equal((await d.pollOnce()).kind, 'REJECTED');
    assert.equal(act.pulses, 0);
    assert.deepEqual(api.acks.map((a) => a.body.reason), ['TTL_TOO_LONG', 'UNSUPPORTED_COMMAND']);
  });

  it('awaria elementu wykonawczego → ACK FAILURE ACTUATOR_ERROR', async () => {
    act.fail = true;
    const d = mk();
    api.issue('c1');
    const out = await d.pollOnce();
    assert.equal(out.kind, 'REJECTED');
    assert.equal(api.acks[0]!.body.reason, 'ACTUATOR_ERROR');
  });
});

describe('SmartGate — sieć, duplikaty, restart', () => {
  it('utrata sieci przy pobieraniu → brak impulsu', async () => {
    api.failNext = 1;
    api.issue('c1');
    const out = await mk().pollOnce();
    assert.equal(out.kind, 'NETWORK_ERROR');
    assert.equal(act.pulses, 0);
  });

  it('zgubiony ACK: ponowienie z tym samym wynikiem, BEZ drugiego impulsu', async () => {
    const d = mk();
    api.issue('c1');
    api.failAck = 1;
    const first = await d.pollOnce();
    assert.equal(first.kind, 'EXECUTED');
    assert.equal((first as { ackDelivered: boolean }).ackDelivered, false);
    // serwer nadal podaje c1 (nie dostał ACK) — urządzenie najpierw dosyła zaległy ACK
    const second = await d.pollOnce();
    assert.equal(act.pulses, 1);
    assert.equal(api.acks.length, 1);
    assert.equal(api.acks[0]!.body.result, 'SUCCESS');
    assert.equal(second.kind, 'IDLE');
  });

  it('duplikat dostarczenia tej samej komendy → bez drugiego impulsu', async () => {
    const faults: Faults = { ...NO_FAULTS, duplicateDelivery: true };
    const d = mk({ transport: withFaults(api, () => faults, rng(1)) });
    api.issue('c1');
    assert.equal((await d.pollOnce()).kind, 'EXECUTED');
    const dup = await d.pollOnce();
    assert.equal(dup.kind, 'DUPLICATE');
    assert.equal(act.pulses, 1);
    assert.equal(api.acks.length, 2);
    assert.equal(api.acks[1]!.body.result, 'SUCCESS');
  });

  it('restart po impulsie, przed ACK: trwały store → brak powtórnego impulsu, ACK dosłany', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sg-'));
    try {
      const path = join(dir, 'state.json');
      api.issue('c1');
      api.failAck = 1;
      await mk({ store: new FileStore(path) }).pollOnce();
      assert.equal(act.pulses, 1);
      // „restart”: nowa instancja z tym samym plikiem
      const out = await mk({ store: new FileStore(path) }).pollOnce();
      assert.equal(act.pulses, 1);
      assert.equal(api.acks.length, 1);
      assert.equal(out.kind, 'IDLE');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('serwer odrzuca ACK definitywnie (404) → nie ponawiamy w nieskończoność', async () => {
    const d = mk();
    api.issue('c1');
    api.ackStatus = 404;
    await d.pollOnce();
    api.ackStatus = null;
    api.queue = [];
    await d.pollOnce();
    assert.equal(api.acks.length, 0);
  });

  it('offline: heartbeat zgłasza błąd, brak impulsu', async () => {
    const faults: Faults = { ...NO_FAULTS, offline: true };
    const d = mk({ transport: withFaults(api, () => faults, rng(1)) });
    api.issue('c1');
    assert.equal((await d.heartbeatOnce()).ok, false);
    assert.equal((await d.pollOnce()).kind, 'NETWORK_ERROR');
    assert.equal(act.pulses, 0);
  });

  it('heartbeat raportuje niską baterię', async () => {
    let sent: unknown;
    const d = mk({ transport: { ...api, nextCommand: api.nextCommand.bind(api), ack: api.ack.bind(api), heartbeat: async (b) => { sent = b; return { serverNow: '' }; } }, battery: () => 8 });
    await d.heartbeatOnce();
    assert.deepEqual(sent, { doorState: 'UNKNOWN', batteryPercent: 8, firmwareVersion: 'sim-0.2.0' });
  });

  it('logi nie zawierają tokenu', async () => {
    const lines: string[] = [];
    const d = mk({ log: (e, data) => lines.push(JSON.stringify({ e, ...data })) });
    api.issue('c1');
    await d.pollOnce();
    assert.ok(lines.length > 0);
    assert.ok(lines.every((l) => !/token|Bearer/i.test(l)));
  });
});
