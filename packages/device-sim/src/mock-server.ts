/**
 * ATRAPA device API do lokalnego uruchomienia symulatora bez backendu Agenta 2.
 * Implementuje wyłącznie ścieżki urządzeń z kontraktu v1 + uproszczone /access/unlock.
 * NIE jest systemem rezerwacji: nie sprawdza biletów, rezerwacji ani ról — to robi prawdziwy backend.
 * Dane w pamięci, czas z wstrzykiwanego zegara.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { AckBody, DoorState } from './types.ts';

export interface MockCommand {
  id: string;
  deviceId: string;
  type: 'UNLOCK';
  status: 'PENDING' | 'ACKED' | 'FAILED' | 'EXPIRED';
  expiresAt: number;
  createdAt: number;
  ackAt?: number;
  reason?: string;
  requestId: string;
}

export interface MockDevice {
  id: string;
  tokenHash: string;
  online: boolean;
  lastSeenAt?: number;
  doorState: DoorState;
  batteryPercent?: number;
}

export interface MockServerOptions {
  /** deviceId → token (przechowywany jako hash). */
  devices: Record<string, string>;
  ttlMs?: number;
  offlineAfterMs?: number;
  now?: () => number;
}

const sha = (s: string) => createHash('sha256').update(s).digest();

export function createMockDeviceApi(o: MockServerOptions) {
  const now = o.now ?? Date.now;
  const ttlMs = o.ttlMs ?? 15_000;
  const offlineAfterMs = o.offlineAfterMs ?? 30_000;
  const devices = new Map<string, MockDevice>(
    Object.entries(o.devices).map(([id, token]) => [id, { id, tokenHash: sha(token).toString('hex'), online: false, doorState: 'UNKNOWN' }]),
  );
  const commands = new Map<string, MockCommand>();
  const byRequest = new Map<string, string>();
  const events: { at: string; type: string; deviceId?: string; commandId?: string; detail?: string }[] = [];
  const ev = (type: string, d: Omit<(typeof events)[number], 'at' | 'type'> = {}) => events.push({ at: new Date(now()).toISOString(), type, ...d });

  const expire = () => {
    for (const c of commands.values()) {
      if (c.status === 'PENDING' && c.expiresAt <= now()) {
        c.status = 'EXPIRED';
        ev('COMMAND_EXPIRED', { deviceId: c.deviceId, commandId: c.id });
      }
    }
  };
  const isOnline = (d: MockDevice) => d.lastSeenAt !== undefined && now() - d.lastSeenAt < offlineAfterMs;

  function authDevice(req: IncomingMessage, id: string): MockDevice | null {
    const d = devices.get(id);
    const h = req.headers.authorization ?? '';
    if (!d || !h.startsWith('Bearer ')) return null;
    const given = sha(h.slice(7));
    return timingSafeEqual(given, Buffer.from(d.tokenHash, 'hex')) ? d : null;
  }

  async function body(req: IncomingMessage): Promise<any> {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 16_384) throw new Error('too large');
    }
    return raw ? JSON.parse(raw) : {};
  }

  function send(res: ServerResponse, status: number, data: unknown) {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(data));
  }
  const err = (res: ServerResponse, status: number, code: string, message: string) => send(res, status, { error: { code, message } });

  async function handle(req: IncomingMessage, res: ServerResponse) {
    expire();
    const url = new URL(req.url ?? '/', 'http://x');
    const p = url.pathname.split('/').filter(Boolean).map(decodeURIComponent); // api v1 ...
    if (p[0] !== 'api' || p[1] !== 'v1') return err(res, 404, 'NOT_FOUND', 'Nieznana ścieżka');
    const r = p.slice(2);

    // --- device API ---
    if (r[0] === 'devices' && r[1]) {
      const d = authDevice(req, r[1]);
      if (!d) return err(res, 401, 'UNAUTHORIZED', 'Nieprawidłowy token urządzenia');
      d.lastSeenAt = now();
      if (req.method === 'GET' && r[2] === 'commands' && r[3] === 'next') {
        const next = [...commands.values()].filter((c) => c.deviceId === d.id && c.status === 'PENDING').sort((a, b) => a.createdAt - b.createdAt)[0];
        return send(res, 200, { command: next ? { id: next.id, type: next.type, expiresAt: new Date(next.expiresAt).toISOString() } : null, serverNow: new Date(now()).toISOString() });
      }
      if (req.method === 'POST' && r[2] === 'commands' && r[3] && r[4] === 'ack') {
        const c = commands.get(r[3]);
        if (!c || c.deviceId !== d.id) return err(res, 404, 'NOT_FOUND', 'Nieznana komenda');
        const b = (await body(req)) as AckBody;
        if (b.result !== 'SUCCESS' && b.result !== 'FAILURE') return err(res, 422, 'VALIDATION', 'result');
        if (c.status === 'ACKED' || c.status === 'FAILED') return send(res, 200, { status: c.status }); // idempotentnie
        if (c.status === 'EXPIRED') {
          ev('ACK_AFTER_EXPIRY', { deviceId: d.id, commandId: c.id, detail: b.result });
          return send(res, 200, { status: 'FAILED' });
        }
        c.status = b.result === 'SUCCESS' ? 'ACKED' : 'FAILED';
        c.ackAt = now();
        if (b.reason) c.reason = b.reason;
        if (b.doorState) d.doorState = b.doorState;
        ev(c.status === 'ACKED' ? 'COMMAND_ACKED' : 'COMMAND_FAILED', { deviceId: d.id, commandId: c.id, detail: b.reason ?? b.doorState ?? 'NO_SENSOR' });
        return send(res, 200, { status: c.status });
      }
      if (req.method === 'POST' && r[2] === 'heartbeat') {
        const b = await body(req);
        d.doorState = b.doorState ?? 'UNKNOWN';
        if (typeof b.batteryPercent === 'number') d.batteryPercent = b.batteryPercent;
        if (d.batteryPercent !== undefined && d.batteryPercent < 15) ev('LOW_BATTERY', { deviceId: d.id, detail: String(d.batteryPercent) });
        return send(res, 200, { serverNow: new Date(now()).toISOString() });
      }
      return err(res, 404, 'NOT_FOUND', 'Nieznana ścieżka');
    }

    // --- uproszczone unlock (ATRAPA: bez weryfikacji rezerwacji) ---
    if (req.method === 'POST' && r[0] === 'access' && r[1] === 'unlock') {
      const b = await body(req);
      if (!b.deviceId || !b.requestId || !b.bookingId) return err(res, 422, 'VALIDATION', 'bookingId, deviceId, requestId');
      const d = devices.get(b.deviceId);
      if (!d) return err(res, 404, 'NOT_FOUND', 'Nieznane urządzenie');
      const existing = byRequest.get(b.requestId);
      if (existing) {
        const c = commands.get(existing)!;
        return send(res, 202, { commandId: c.id, status: c.status, expiresAt: new Date(c.expiresAt).toISOString() });
      }
      if (!isOnline(d)) return err(res, 503, 'DEVICE_OFFLINE', 'Urządzenie offline — skontaktuj się z operatorem');
      const c: MockCommand = { id: `cmd-${randomUUID()}`, deviceId: d.id, type: 'UNLOCK', status: 'PENDING', createdAt: now(), expiresAt: now() + ttlMs, requestId: b.requestId };
      commands.set(c.id, c);
      byRequest.set(b.requestId, c.id);
      ev('COMMAND_ISSUED', { deviceId: d.id, commandId: c.id });
      return send(res, 202, { commandId: c.id, status: 'PENDING', expiresAt: new Date(c.expiresAt).toISOString() });
    }
    if (req.method === 'GET' && r[0] === 'access' && r[1] === 'commands' && r[2]) {
      const c = commands.get(r[2]);
      if (!c) return err(res, 404, 'NOT_FOUND', 'Nieznana komenda');
      return send(res, 200, { commandId: c.id, status: c.status, ...(c.ackAt ? { ackAt: new Date(c.ackAt).toISOString() } : {}), ...(c.reason ? { reason: c.reason } : {}) });
    }
    if (req.method === 'GET' && r[0] === 'events') return send(res, 200, { items: events.slice(-100) });
    if (req.method === 'GET' && r[0] === 'devices') {
      return send(res, 200, { items: [...devices.values()].map((dev) => { const { tokenHash: _t, ...d } = dev; return { ...d, online: isOnline(dev), lastSeenAt: d.lastSeenAt ? new Date(d.lastSeenAt).toISOString() : null }; }) });
    }
    return err(res, 404, 'NOT_FOUND', 'Nieznana ścieżka');
  }

  const server: Server = createServer((req, res) => {
    handle(req, res).catch(() => err(res, 400, 'BAD_REQUEST', 'Niepoprawne żądanie'));
  });
  return { server, commands, devices, events };
}
