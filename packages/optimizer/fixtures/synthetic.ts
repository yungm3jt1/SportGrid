/**
 * DANE SYNTETYCZNE — deterministyczny generator (stały seed) wejścia optymalizatora na N dni.
 *
 * To jest ZAPASOWE źródło do benchmarku, dopóki Agent 2 nie udostępni eksportu z seeda PostgreSQL
 * (`scripts/benchmark.ts --input <plik.json>`). Docelowo benchmark ma działać na tym samym seedzie,
 * którego używa cała aplikacja. Układ zasobów odpowiada mockowi frontendu (lib/client/mock-transport.ts).
 * Nic tutaj nie jest statystyką MOSiR.
 */
import type { AvailabilitySlot, DemandRequest, OptimizerInput, OptimizerResource, StaffWindow } from '../src/types.ts';

export const SYNTHETIC_SEED = 20261210;

const RES: OptimizerResource[] = [
  { id: 'pitch-01-field', facilityId: 'pitch-01', facilityKind: 'PITCH', mode: 'EXCLUSIVE', sports: ['football'], capacity: 22, priceGrossGrosze: 6000, durationMinutes: 60, bufferMinutes: 0, requiresStaff: false },
  { id: 'pitch-02-field', facilityId: 'pitch-02', facilityKind: 'PITCH', mode: 'EXCLUSIVE', sports: ['football'], capacity: 22, priceGrossGrosze: 0, durationMinutes: 60, bufferMinutes: 0, requiresStaff: false },
  { id: 'hall-01-main', facilityId: 'hall-01', facilityKind: 'HALL', mode: 'EXCLUSIVE', sports: ['volleyball', 'basketball', 'futsal', 'badminton'], capacity: 30, priceGrossGrosze: 9000, durationMinutes: 60, bufferMinutes: 15, requiresStaff: false },
  { id: 'hall-02-main', facilityId: 'hall-02', facilityKind: 'HALL', mode: 'EXCLUSIVE', sports: ['volleyball', 'basketball', 'futsal', 'badminton'], capacity: 24, priceGrossGrosze: 7000, durationMinutes: 60, bufferMinutes: 15, requiresStaff: false },
  { id: 'pool-01-lane-1', facilityId: 'pool-01', facilityKind: 'POOL', mode: 'CAPACITY', sports: ['swimming'], capacity: 6, priceGrossGrosze: 1500, durationMinutes: 60, bufferMinutes: 0, requiresStaff: true },
  { id: 'pool-01-lane-2', facilityId: 'pool-01', facilityKind: 'POOL', mode: 'CAPACITY', sports: ['swimming'], capacity: 6, priceGrossGrosze: 1500, durationMinutes: 60, bufferMinutes: 0, requiresStaff: true },
];

interface Group { id: string; sport: string; size: [number, number]; home: string; slackMin: number; budget?: number }

/** 20 fikcyjnych grup sportowych. */
const GROUPS: Group[] = [
  ...['orly', 'husaria', 'oldboys', 'juniorzy', 'kp-czuby', 'amatorzy', 'lzs'].map((n, i) => ({ id: `grp-football-${n}`, sport: 'football', size: [10, 18] as [number, number], home: i % 2 ? 'pitch-02' : 'pitch-01', slackMin: [0, 60, 120, 30][i % 4]! })),
  ...['siatka-mix', 'seniorzy', 'licealistki', 'kosz-3x3', 'kosz-weterani', 'badminton-klub', 'futsal-wieczor'].map((n, i) => ({
    id: `grp-hall-${n}`,
    sport: ['volleyball', 'volleyball', 'volleyball', 'basketball', 'basketball', 'badminton', 'futsal'][i]!,
    size: [8, 16] as [number, number],
    home: i % 3 ? 'hall-01' : 'hall-02',
    slackMin: [0, 30, 90, 0, 60, 120, 30][i]!,
    ...(i === 4 ? { budget: 8000 } : {}),
  })),
  ...['masters', 'tri-klub', 'seniorzy-aqua', 'rodziny', 'uks-delfin', 'nauka-doroslych'].map((n, i) => ({ id: `grp-swim-${n}`, sport: 'swimming', size: [2, 6] as [number, number], home: 'pool-01', slackMin: [0, 60, 30, 120, 0, 60][i]! })),
];

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Czas lokalny Warszawy → ISO UTC (zakres grudzień–luty = CET, UTC+1; poza nim użyj seeda z backendu). */
function local(date: string, h: number, m = 0): string {
  return new Date(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+01:00`).toISOString();
}

function addDays(date: string, d: number): string {
  const t = new Date(`${date}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
}

export function generateSynthetic(opts: { startDate?: string; days?: number; seed?: number } = {}): OptimizerInput {
  const start = opts.startDate ?? '2026-12-14';
  const days = opts.days ?? 14;
  const rand = rng(opts.seed ?? SYNTHETIC_SEED);
  const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  const slots: AvailabilitySlot[] = [];
  const staffWindows: StaffWindow[] = [];
  const requests: DemandRequest[] = [];
  let reqSeq = 0;

  for (let d = 0; d < days; d++) {
    const date = addDays(start, d);
    const dow = new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 = niedziela
    const weekend = dow === 0 || dow === 6;
    const [open, close] = weekend ? [9, 20] : [16, 22];

    // Pierwszeństwo szkoły / serwis / zmiany harmonogramu (godziny zablokowane).
    const blocked = (resId: string, h: number): boolean => {
      if (resId === 'hall-01-main' && !weekend && (dow === 1 || dow === 3) && h < 18) return true; // SKS
      if (resId === 'pitch-01-field' && !weekend && (dow === 2 || dow === 4) && h < 17) return true; // trening szkolny
      if (resId === 'hall-02-main' && d >= 2 && d <= 4) return true; // remont (MAINTENANCE)
      if (resId === 'hall-01-main' && d === 8 && h >= 18 && h < 20) return true; // zmiana harmonogramu: wydarzenie szkolne
      if (resId === 'pitch-02-field' && d === 10) return true; // obiekt niedostępny (awaria oświetlenia)
      return false;
    };

    for (const res of RES) {
      for (let h = open; h < close; h++) {
        if (blocked(res.id, h)) continue;
        if (res.mode === 'EXCLUSIVE') {
          if (rand() < 0.3) continue; // istniejąca rezerwacja (HOLD/CONFIRMED)
          slots.push({ resourceId: res.id, startAt: local(date, h), endAt: local(date, h + 1), remainingCapacity: 1 });
        } else {
          const left = res.capacity - int(0, 4);
          if (left > 0) slots.push({ resourceId: res.id, startAt: local(date, h), endAt: local(date, h + 1), remainingCapacity: left });
        }
      }
    }
    if (d !== 9) {
      // d = 9: brak ratownika (zwolnienie) — basen niedostępny mimo slotów.
      staffWindows.push({ facilityId: 'pool-01', startAt: local(date, weekend ? 10 : 16, weekend ? 0 : 30), endAt: local(date, weekend ? 18 : 21, weekend ? 0 : 30) });
    }

    for (const g of GROUPS) {
      if (rand() > (weekend ? 0.55 : 0.45)) continue;
      const dur = g.sport === 'swimming' ? 60 : rand() < 0.3 ? 90 : 60;
      const h = weekend ? int(10, 17) : int(17, 20);
      const earliest = local(date, h);
      const latestEnd = new Date(Date.parse(earliest) + (dur + g.slackMin) * 60_000).toISOString();
      const created = new Date(Date.parse(local(date, 8)) - int(1, 6 * 24 * 60) * 60_000).toISOString();
      reqSeq++;
      requests.push({
        id: `dr-${date}-${String(reqSeq).padStart(4, '0')}`,
        requestedSport: g.sport,
        earliestStart: earliest,
        latestEnd,
        durationMinutes: dur,
        partySize: int(g.size[0], g.size[1]),
        preferredFacilityIds: rand() < 0.8 ? [g.home] : [],
        flexibilityMinutes: rand() < 0.4 ? 30 : 0,
        createdAt: created,
        ...(g.budget !== undefined ? { maxPriceGrosze: g.budget } : {}),
      });
    }
    // Przypadki brzegowe: sport bez obiektu i zbyt duża grupa (bez dzielenia).
    if (d % 5 === 0) {
      reqSeq++;
      requests.push({ id: `dr-${date}-${String(reqSeq).padStart(4, '0')}`, requestedSport: 'tennis', earliestStart: local(date, 18), latestEnd: local(date, 20), durationMinutes: 60, partySize: 4, preferredFacilityIds: [], flexibilityMinutes: 0, createdAt: local(date, 7) });
    }
    if (d % 7 === 3) {
      reqSeq++;
      requests.push({ id: `dr-${date}-${String(reqSeq).padStart(4, '0')}`, requestedSport: 'handball', earliestStart: local(date, 18), latestEnd: local(date, 21), durationMinutes: 60, partySize: 40, preferredFacilityIds: ['hall-01'], flexibilityMinutes: 0, createdAt: local(date, 7) });
    }
  }

  return {
    from: local(start, 0),
    to: local(addDays(start, days), 0),
    resources: RES,
    slots,
    staffWindows,
    requests,
  };
}
