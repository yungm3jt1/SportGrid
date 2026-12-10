/**
 * SmartGate — logika urządzenia (symulator; ta sama logika jest wzorcem dla firmware ESP32).
 *
 * Gwarancje:
 * - impuls najwyżej raz na commandId (ID zapisywane trwale PRZED impulsem — restart nie powtarza),
 * - ważność komendy oceniana zegarem SERWERA (serverNow) + lokalny monotoniczny deadline,
 * - brak sieci / brak pewności aktualności → brak impulsu,
 * - ACK idempotentny: ponawiany z tym samym wynikiem, bez ponownego impulsu,
 * - ACK potwierdza impuls; stan drzwi wysyłany tylko, gdy jest czujnik.
 * Logujemy ID i statusy — nigdy tokenów ani kodów dostępu.
 */
import { ApiError, NetworkError, type AckBody, type DeviceTransport, type DoorState } from './types.ts';

export interface Actuator {
  /** Krótki, ograniczony impuls elementu wykonawczego. Rzuca wyjątek przy awarii. */
  pulse(ms: number): Promise<void>;
}

export interface DoorSensor {
  read(): DoorState;
}

/** Trwały magazyn deduplikacji + niewysłanych ACK (plik JSON w symulatorze, NVS na ESP32). */
export interface DeviceStore {
  seen(id: string): boolean;
  markSeen(id: string): void;
  pendingAcks(): Map<string, AckBody>;
  setPendingAck(id: string, body: AckBody): void;
  clearPendingAck(id: string): void;
  lastResult(id: string): AckBody | undefined;
}

export class MemoryStore implements DeviceStore {
  protected ids: string[] = [];
  protected results = new Map<string, AckBody>();
  protected pending = new Map<string, AckBody>();
  private readonly limit: number;
  constructor(limit = 500) {
    this.limit = limit;
  }
  seen(id: string) { return this.ids.includes(id); }
  markSeen(id: string) {
    if (this.seen(id)) return;
    this.ids.push(id);
    while (this.ids.length > this.limit) this.results.delete(this.ids.shift()!);
    this.persist();
  }
  pendingAcks() { return new Map(this.pending); }
  setPendingAck(id: string, body: AckBody) { this.pending.set(id, body); this.results.set(id, body); this.persist(); }
  clearPendingAck(id: string) { this.pending.delete(id); this.persist(); }
  lastResult(id: string) { return this.results.get(id); }
  protected persist(): void {}
}

export type PollOutcome =
  | { kind: 'IDLE' }
  | { kind: 'NETWORK_ERROR'; message: string }
  | { kind: 'API_ERROR'; status: number; code?: string | undefined }
  | { kind: 'EXECUTED'; commandId: string; ack: AckBody; ackDelivered: boolean }
  | { kind: 'REJECTED'; commandId: string; ack: AckBody; ackDelivered: boolean }
  | { kind: 'DUPLICATE'; commandId: string; ackDelivered: boolean };

export interface DeviceOptions {
  deviceId: string;
  transport: DeviceTransport;
  actuator: Actuator;
  store: DeviceStore;
  /** Brak czujnika → ACK bez doorState (potwierdza tylko impuls). */
  sensor?: DoorSensor;
  /** Zegar monotoniczny w ms (testy: kontrolowany). */
  monoNow?: () => number;
  pulseMs?: number;
  /** Margines bezpieczeństwa przed TTL — nie zaczynamy impulsu tuż przed wygaśnięciem. */
  ttlSafetyMs?: number;
  /** Maks. akceptowany TTL (ochrona przed „wiecznymi” komendami). */
  maxTtlMs?: number;
  log?: (event: string, data?: Record<string, unknown>) => void;
  /** Wstrzykiwane opóźnienie przetwarzania (symulacja wolnego urządzenia). */
  beforeExecute?: () => Promise<void>;
  battery?: () => number | undefined;
  firmwareVersion?: string;
}

export class SmartGateDevice {
  private readonly o: Required<Pick<DeviceOptions, 'pulseMs' | 'ttlSafetyMs' | 'maxTtlMs' | 'monoNow' | 'log'>> & DeviceOptions;

  constructor(opts: DeviceOptions) {
    this.o = {
      pulseMs: 800,
      ttlSafetyMs: 500,
      maxTtlMs: 60_000,
      monoNow: () => performance.now(),
      log: () => {},
      ...opts,
    };
  }

  doorState(): DoorState {
    return this.o.sensor?.read() ?? 'UNKNOWN';
  }

  /** Jeden cykl: najpierw dostarcz zaległe ACK, potem pobierz następną komendę. */
  async pollOnce(): Promise<PollOutcome> {
    const { transport, store, log } = this.o;
    await this.flushPendingAcks();

    let res;
    const t0 = this.o.monoNow();
    try {
      res = await transport.nextCommand();
    } catch (e) {
      return this.fail(e);
    }
    const cmd = res.command;
    if (!cmd) return { kind: 'IDLE' };

    if (store.seen(cmd.id)) {
      // Duplikat (np. ACK zgubiony, serwer podał ponownie) — tylko ponów ACK, bez impulsu.
      const prev = store.lastResult(cmd.id) ?? { result: 'FAILURE', reason: 'DUPLICATE_UNKNOWN_RESULT' };
      log('command.duplicate', { commandId: cmd.id });
      const delivered = await this.sendAck(cmd.id, prev);
      return { kind: 'DUPLICATE', commandId: cmd.id, ackDelivered: delivered };
    }
    // Zapis PRZED jakąkolwiek akcją: at-most-once także przy restarcie w trakcie.
    store.markSeen(cmd.id);

    const reject = async (reason: string): Promise<PollOutcome> => {
      const ack: AckBody = { result: 'FAILURE', reason };
      store.setPendingAck(cmd.id, ack);
      log('command.rejected', { commandId: cmd.id, reason });
      const delivered = await this.sendAck(cmd.id, ack);
      return { kind: 'REJECTED', commandId: cmd.id, ack, ackDelivered: delivered };
    };

    if (cmd.type !== 'UNLOCK') return reject('UNSUPPORTED_COMMAND');
    const serverNow = Date.parse(res.serverNow);
    const expiresAt = Date.parse(cmd.expiresAt);
    if (Number.isNaN(serverNow) || Number.isNaN(expiresAt)) return reject('INVALID_TIMESTAMP');
    const ttl = expiresAt - serverNow;
    if (ttl <= 0) return reject('EXPIRED');
    if (ttl > this.o.maxTtlMs) return reject('TTL_TOO_LONG');
    // Lokalny deadline liczony od WYSŁANIA zapytania (pesymistycznie wobec opóźnienia sieci).
    const deadline = t0 + ttl;

    if (this.o.beforeExecute) await this.o.beforeExecute();
    if (this.o.monoNow() + this.o.ttlSafetyMs >= deadline) return reject('EXPIRED');

    let ack: AckBody;
    try {
      await this.o.actuator.pulse(this.o.pulseMs);
      ack = { result: 'SUCCESS' };
      if (this.o.sensor) ack.doorState = this.o.sensor.read();
      log('command.executed', { commandId: cmd.id, doorState: ack.doorState ?? 'NO_SENSOR' });
    } catch {
      ack = { result: 'FAILURE', reason: 'ACTUATOR_ERROR' };
      log('command.actuator_error', { commandId: cmd.id });
    }
    store.setPendingAck(cmd.id, ack);
    const delivered = await this.sendAck(cmd.id, ack);
    return { kind: ack.result === 'SUCCESS' ? 'EXECUTED' : 'REJECTED', commandId: cmd.id, ack, ackDelivered: delivered };
  }

  async heartbeatOnce(): Promise<{ ok: true; serverNow: string } | { ok: false; message: string }> {
    try {
      const battery = this.o.battery?.();
      const r = await this.o.transport.heartbeat({
        doorState: this.doorState(),
        ...(battery !== undefined ? { batteryPercent: battery } : {}),
        firmwareVersion: this.o.firmwareVersion ?? 'sim-0.2.0',
      });
      this.o.log('heartbeat.ok', { battery });
      return { ok: true, serverNow: r.serverNow };
    } catch (e) {
      this.o.log('heartbeat.error', { error: (e as Error).name });
      return { ok: false, message: (e as Error).message };
    }
  }

  private async flushPendingAcks(): Promise<void> {
    for (const [id, body] of this.o.store.pendingAcks()) await this.sendAck(id, body);
  }

  private async sendAck(id: string, body: AckBody): Promise<boolean> {
    try {
      const r = await this.o.transport.ack(id, body);
      this.o.store.clearPendingAck(id);
      this.o.log('ack.sent', { commandId: id, result: body.result, status: r.status });
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) {
        // Serwer odrzucił ACK definitywnie (np. 404/409) — nie ponawiamy w nieskończoność.
        this.o.store.clearPendingAck(id);
        this.o.log('ack.rejected_by_server', { commandId: id, status: e.status, code: e.code });
        return false;
      }
      this.o.log('ack.deferred', { commandId: id, error: (e as Error).name });
      return false;
    }
  }

  private fail(e: unknown): PollOutcome {
    if (e instanceof ApiError) {
      this.o.log('poll.api_error', { status: e.status, code: e.code });
      return { kind: 'API_ERROR', status: e.status, code: e.code };
    }
    const message = e instanceof NetworkError ? e.message : (e as Error)?.message ?? 'unknown';
    this.o.log('poll.network_error', { error: (e as Error)?.name });
    return { kind: 'NETWORK_ERROR', message };
  }
}
