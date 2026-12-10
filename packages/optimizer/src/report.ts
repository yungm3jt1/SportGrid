import { prepareResources } from './candidates.ts';
import { mergeIntervals, toIso, toMin, warsawHourOf, type Interval } from './time.ts';
import type { Assignment, OptimizerInput, OptimizerResult, UnassignedReason } from './types.ts';

export interface ResourceUtilization {
  resourceId: string;
  mode: 'EXCLUSIVE' | 'CAPACITY';
  /** EXCLUSIVE: minuty zasobu; CAPACITY: osobo-minuty. */
  available: number;
  used: number;
  ratio: number;
  /** Tylko EXCLUSIVE: wolne okna po przydziale, w których zmieści się standardowy blok. */
  unusedWindows: { startAt: string; endAt: string }[];
}

export interface UtilizationReport {
  /** Wykorzystane resource-minutes / dostępne resource-minutes (tylko EXCLUSIVE). */
  exclusive: { available: number; used: number; ratio: number };
  /** Wykorzystane person-minutes / dostępne person-capacity-minutes (tylko CAPACITY). */
  capacity: { available: number; used: number; ratio: number };
  resources: ResourceUtilization[];
  note: string;
}

/**
 * Wykorzystanie WOLNEGO czasu z wejścia przez rekomendowane przydziały (symulacja, nie dane rzeczywiste).
 * Mianownik = wolne okna przekazane w input.slots w zakresie [from, to) — porównuj tylko te same zakresy.
 */
export function computeUtilization(input: OptimizerInput, assignments: Assignment[]): UtilizationReport {
  const from = toMin(input.from);
  const to = toMin(input.to);
  const clip = (i: Interval): Interval => ({ start: Math.max(i.start, from), end: Math.min(i.end, to) });
  const resources = prepareResources(input).map((pr): ResourceUtilization => {
    const mine = assignments.filter((a) => a.resourceId === pr.res.id).map((a) => ({ start: toMin(a.startAt), end: toMin(a.endAt), party: a.partySize }));
    if (pr.res.mode === 'EXCLUSIVE') {
      const free = pr.freeWindows.map(clip).filter((w) => w.end > w.start);
      const available = free.reduce((s, w) => s + (w.end - w.start), 0);
      const used = mine.reduce((s, a) => s + (a.end - a.start), 0);
      const unusedWindows = subtract(free, mine)
        .filter((w) => w.end - w.start >= pr.res.durationMinutes)
        .map((w) => ({ startAt: toIso(w.start), endAt: toIso(w.end) }));
      return { resourceId: pr.res.id, mode: 'EXCLUSIVE', available, used, ratio: ratio(used, available), unusedWindows };
    }
    const available = pr.slots.map((s) => ({ ...clip(s), cap: s.cap })).filter((s) => s.end > s.start).reduce((s, x) => s + x.cap * (x.end - x.start), 0);
    const used = mine.reduce((s, a) => s + a.party * (a.end - a.start), 0);
    return { resourceId: pr.res.id, mode: 'CAPACITY', available, used, ratio: ratio(used, available), unusedWindows: [] };
  });
  const sum = (mode: 'EXCLUSIVE' | 'CAPACITY') => {
    const rs = resources.filter((r) => r.mode === mode);
    const available = rs.reduce((s, r) => s + r.available, 0);
    const used = rs.reduce((s, r) => s + r.used, 0);
    return { available, used, ratio: ratio(used, available) };
  };
  return {
    exclusive: sum('EXCLUSIVE'),
    capacity: sum('CAPACITY'),
    resources,
    note: 'Symulacja na danych demo. Mianownik: wolne okna MOSiR po odjęciu szkoły/serwisu/rezerwacji. Nie jest to pomiar rzeczywistego efektu pilotażu.',
  };
}

function ratio(used: number, available: number): number {
  return available > 0 ? Math.round((used / available) * 1000) / 1000 : 0;
}

function subtract(windows: Interval[], taken: Interval[]): Interval[] {
  let rest = windows.map((w) => ({ ...w }));
  for (const t of mergeIntervals(taken)) {
    rest = rest.flatMap((w) => {
      if (t.end <= w.start || t.start >= w.end) return [w];
      const parts: Interval[] = [];
      if (t.start > w.start) parts.push({ start: w.start, end: t.start });
      if (t.end < w.end) parts.push({ start: t.end, end: w.end });
      return parts;
    });
  }
  return rest;
}

export interface UnmetDemandRow {
  sport: string;
  /** Godzina (Europe/Warsaw) preferowanego startu. */
  hourLocal: number;
  /** Pierwszy preferowany obiekt lub "*" gdy brak preferencji. */
  facilityId: string;
  requests: number;
  persons: number;
  reasons: Partial<Record<UnassignedReason, number>>;
}

/** Raport „gdzie brakuje godzin”: agregacja nieobsłużonych żądań wg sportu, godziny i obiektu. */
export function aggregateUnmetDemand(input: OptimizerInput, result: OptimizerResult): UnmetDemandRow[] {
  const byId = new Map(input.requests.map((r) => [r.id, r]));
  const rows = new Map<string, UnmetDemandRow>();
  for (const u of result.unassigned) {
    const r = byId.get(u.requestId);
    if (!r) continue;
    const row: UnmetDemandRow = {
      sport: r.requestedSport,
      hourLocal: warsawHourOf(toMin(r.earliestStart)),
      facilityId: [...r.preferredFacilityIds].sort()[0] ?? '*',
      requests: 0,
      persons: 0,
      reasons: {},
    };
    const key = `${row.sport}|${row.hourLocal}|${row.facilityId}`;
    const agg = rows.get(key) ?? row;
    agg.requests++;
    agg.persons += r.partySize;
    agg.reasons[u.reason] = (agg.reasons[u.reason] ?? 0) + 1;
    rows.set(key, agg);
  }
  return [...rows.values()].sort((a, b) => b.persons - a.persons || a.sport.localeCompare(b.sport) || a.hourLocal - b.hourLocal || a.facilityId.localeCompare(b.facilityId));
}
