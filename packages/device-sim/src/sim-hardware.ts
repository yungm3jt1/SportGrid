/**
 * Symulowany sprzęt i wstrzykiwanie awarii. Wszystko deterministyczne przy danym seedzie.
 * SYMULACJA — nie jest to sterowanie rzeczywistym zamkiem.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { MemoryStore, type Actuator, type DoorSensor } from './device.ts';
import { NetworkError, type AckBody, type DeviceTransport, type DoorState } from './types.ts';

export interface Faults {
  /** Prawdopodobieństwo zerwania połączenia na zapytanie (0–1). */
  networkDropRate: number;
  /** Prawdopodobieństwo awarii elementu wykonawczego (0–1). */
  actuatorFailureRate: number;
  /** Opóźnienie przetwarzania przed impulsem (ms). */
  processingDelayMs: number;
  /** Niski poziom baterii (raportowany w heartbeat). */
  lowBattery: boolean;
  /** Serwer/sieć podaje tę samą komendę ponownie (symulacja zgubionego ACK). */
  duplicateDelivery: boolean;
  /** Całkowity brak sieci. */
  offline: boolean;
}

export const NO_FAULTS: Faults = {
  networkDropRate: 0,
  actuatorFailureRate: 0,
  processingDelayMs: 0,
  lowBattery: false,
  duplicateDelivery: false,
  offline: false,
};

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Symulowane drzwi: impuls zwalnia rygiel, „osoba” otwiera i drzwi same się zamykają. */
export class SimDoor implements Actuator, DoorSensor {
  state: DoorState = 'CLOSED';
  pulses = 0;
  private readonly rand: () => number;
  private readonly faults: () => Faults;
  private readonly openForMs: number;

  constructor(rand: () => number, faults: () => Faults, openForMs = 3000) {
    this.rand = rand;
    this.faults = faults;
    this.openForMs = openForMs;
  }

  async pulse(_ms: number): Promise<void> {
    if (this.rand() < this.faults().actuatorFailureRate) throw new Error('actuator fault (sim)');
    this.pulses++;
    this.state = 'OPEN';
    const t = setTimeout(() => { this.state = 'CLOSED'; }, this.openForMs);
    t.unref?.();
  }

  read(): DoorState {
    return this.state;
  }
}

/** Nakładka na transport, która wstrzykuje awarie sieci i duplikaty. */
export function withFaults(inner: DeviceTransport, faults: () => Faults, rand: () => number): DeviceTransport {
  let lastCmd: Awaited<ReturnType<DeviceTransport['nextCommand']>> | null = null;
  const gate = () => {
    const f = faults();
    if (f.offline || rand() < f.networkDropRate) throw new NetworkError('network unreachable (sim)');
  };
  return {
    async nextCommand() {
      gate();
      if (faults().duplicateDelivery && lastCmd?.command) {
        const dup = lastCmd;
        lastCmd = null;
        return dup;
      }
      const r = await inner.nextCommand();
      if (r.command) lastCmd = r;
      return r;
    },
    async ack(id, body) {
      gate();
      return inner.ack(id, body);
    },
    async heartbeat(body) {
      gate();
      return inner.heartbeat(body);
    },
  };
}

/** Trwały magazyn deduplikacji w pliku JSON (zapis atomowy przez rename). */
export class FileStore extends MemoryStore {
  private readonly path: string;

  constructor(path: string, limit = 500) {
    super(limit);
    this.path = path;
    if (existsSync(path)) {
      const data = JSON.parse(readFileSync(path, 'utf8')) as { ids?: string[]; results?: [string, AckBody][]; pending?: [string, AckBody][] };
      this.ids = data.ids ?? [];
      this.results = new Map(data.results ?? []);
      this.pending = new Map(data.pending ?? []);
    }
  }

  protected override persist(): void {
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify({ ids: this.ids, results: [...this.results], pending: [...this.pending] }));
    renameSync(tmp, this.path);
  }
}
