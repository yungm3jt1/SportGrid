/**
 * Benchmark: alokacja vs FIFO na IDENTYCZNYM wejściu (te same żądania, sloty, zasoby, personel, ograniczenia).
 * Wyniki są obliczane przy każdym uruchomieniu — żadnych wpisanych na sztywno statystyk.
 * Dane wejściowe pochodzą z syntetycznego seeda — to NIE są statystyki MOSiR.
 */
import { recommend, recommendFifo } from './index.ts';
import { buildCandidates, prepareResources, slotModeOf } from './candidates.ts';
import { computeUtilization } from './report.ts';
import { toIso, toMin } from './time.ts';
import type { Assignment, AvailabilitySlot, OptimizerInput, OptimizerResource, Unassigned, UnassignedReason } from './types.ts';

export const SYNTHETIC_LABEL = 'DANE SYNTETYCZNE (demo) — nie są to rzeczywiste statystyki MOSiR';

export interface SideStats {
  assignedRequests: number;
  totalRequests: number;
  /** Osobo-minuty z ŻĄDANEGO czasu gry (servedMinutes). */
  assignedPersonMinutes: number;
  /** Osobo-minuty z DŁUGOŚCI ZAREZERWOWANEGO SLOTU (definicja backendu `validated`); ≥ assignedPersonMinutes. */
  bookedSlotPersonMinutes: number;
  servedPersons: number;
  preferredFacilityHits: number;
  utilizationExclusive: number;
  utilizationCapacity: number;
  unassignedByReason: Partial<Record<UnassignedReason, number>>;
}

export interface BenchmarkReport {
  label: string;
  dataSource: string;
  period: { from: string; to: string };
  partitions: number;
  optimizer: SideStats & { provenOptimalPartitions: number; runtimeMs: number };
  fifo: SideStats & { runtimeMs: number };
  /** Dowód identycznych warunków: obie metody korzystają z tych samych zbiorów kandydatów. */
  conditions: {
    slotMode: 'WINDOWS' | 'EXACT_SLOTS';
    /** Żądania z ≥1 dopuszczalnym kandydatem (wspólne dla obu metod). */
    eligibleRequests: number;
    /** Łączna liczba kandydatów (żądanie × slot) — identyczna dla obu metod. */
    candidatePairs: number;
    /** true = partycjonowanie po dniach nie zmieniło zbioru kandydatów żadnego żądania. */
    candidateSetsIdentical: boolean;
    /** Żądania, którym limit odciął kandydatów (0 = pełne zbiory). */
    truncatedRequests: number;
  };
  delta: { assignedRequests: number; assignedPersonMinutes: number; bookedSlotPersonMinutes: number; servedPersons: number };
  assumptions: string[];
  /** Rozszerzenie (integracja): przydziały obu metod — backend niezależnie weryfikuje ich rezerwowalność. */
  assignments?: { optimizer: Assignment[]; fifo: Assignment[] };
}

const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' });

/**
 * Optymalizator działa per dzień lokalny (Europe/Warsaw), aby przeszukiwanie było dokładne.
 * Kolejne dni widzą sloty pomniejszone o wcześniejsze przydziały, więc dni nie dzielą tego samego zasobu podwójnie.
 * FIFO działa globalnie w kolejności zgłoszeń — to jego naturalny tryb.
 */
export function runBenchmark(input: OptimizerInput, dataSource: string, now: () => number = () => performance.now()): BenchmarkReport {
  const t0 = now();
  const mode = slotModeOf(input);
  // Zbiory kandydatów liczone raz na pełnym wejściu — to widzi FIFO (globalnie).
  const globalRc = buildCandidates(input, prepareResources(input));
  const key = (c: { resIdx: number; start: number; end: number }) => `${c.resIdx}|${c.start}|${c.end}`;
  const globalSets = new Map(globalRc.map((r) => [r.request.id, r.candidates.map(key).sort().join(',')]));
  let identical = true;
  const groups = new Map<string, typeof input.requests>();
  for (const r of input.requests) {
    const k = dayKey.format(new Date(r.earliestStart));
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  let slots = input.slots;
  const assignments: Assignment[] = [];
  const unassigned: Unassigned[] = [];
  let proven = 0;
  for (const k of [...groups.keys()].sort()) {
    const partInput = { ...input, requests: groups.get(k)!, slots };
    // Partycja widzi sloty pomniejszone o wcześniejsze dni — sprawdzamy, że to nie zmienia kandydatów.
    for (const r of buildCandidates(partInput, prepareResources(partInput))) {
      if (globalSets.get(r.request.id) !== r.candidates.map(key).sort().join(',')) identical = false;
    }
    const part = recommend(partInput);
    assignments.push(...part.assignments);
    unassigned.push(...part.unassigned);
    if (part.metrics.provenOptimal) proven++;
    slots = consume(slots, input.resources, part.assignments, slotModeOf(input));
  }
  const runtimeMs = Math.round((now() - t0) * 100) / 100;
  const tf = now();
  const fifo = recommendFifo(input);
  const fifoRuntimeMs = Math.round((now() - tf) * 100) / 100;

  const opt = stats(input, assignments, unassigned);
  const base = stats(input, fifo.assignments, fifo.unassigned);
  return {
    label: SYNTHETIC_LABEL,
    dataSource,
    period: { from: input.from, to: input.to },
    partitions: groups.size,
    optimizer: { ...opt, provenOptimalPartitions: proven, runtimeMs },
    fifo: { ...base, runtimeMs: fifoRuntimeMs },
    conditions: {
      slotMode: mode,
      eligibleRequests: globalRc.filter((r) => r.candidates.length > 0).length,
      candidatePairs: globalRc.reduce((s, r) => s + r.candidates.length, 0),
      candidateSetsIdentical: identical,
      truncatedRequests: globalRc.filter((r) => r.truncated > 0).length,
    },
    delta: {
      assignedRequests: opt.assignedRequests - base.assignedRequests,
      assignedPersonMinutes: opt.assignedPersonMinutes - base.assignedPersonMinutes,
      bookedSlotPersonMinutes: opt.bookedSlotPersonMinutes - base.bookedSlotPersonMinutes,
      servedPersons: opt.servedPersons - base.servedPersons,
    },
    assumptions: [
      'Obie metody: te same żądania, wolne sloty, zasoby, okna personelu i ograniczenia twarde.',
      'FIFO: kolejność createdAt, najwcześniejszy dopuszczalny termin, bez lookahead.',
      'Alokacja: cel główny = liczba obsłużonych grup, potem score (preferencje, przesunięcie, koszt/os., dystans, fragmentacja).',
      mode === 'EXACT_SLOTS'
        ? 'Kandydaci = całe sloty z backendu (EXACT_SLOTS) — każdy przydział odpowiada slotowi przyjmowanemu przez POST /bookings/hold.'
        : 'Kandydaci = starty na siatce 15 min w wolnych oknach (WINDOWS) — analiza hipotetyczna, nie wszystkie przydziały są rezerwowalne.',
      'Optimum udowodnione tylko dla partycji oznaczonych jako provenOptimal i względem zbioru kandydatów.',
      'Osobo-minuty: assignedPersonMinutes = żądany czas gry; bookedSlotPersonMinutes = długość zarezerwowanego slotu (definicja backendu). Różnią się, gdy slot jest dłuższy niż żądanie.',
      'Utilization = wykorzystane / wolne minuty po odjęciu szkoły, serwisu i istniejących rezerwacji; CAPACITY liczone osobno w osobo-minutach.',
      'Wynik symulacji nie jest prognozą rzeczywistego wzrostu wykorzystania obiektów.',
    ],
    assignments: { optimizer: assignments, fifo: fifo.assignments },
  };
}

function stats(input: OptimizerInput, assignments: Assignment[], unassigned: Unassigned[]): SideStats {
  const reqs = new Map(input.requests.map((r) => [r.id, r]));
  const util = computeUtilization(input, assignments);
  const byReason: Partial<Record<UnassignedReason, number>> = {};
  for (const u of unassigned) byReason[u.reason] = (byReason[u.reason] ?? 0) + 1;
  return {
    assignedRequests: assignments.length,
    totalRequests: input.requests.length,
    // osobo-minuty z żądanego czasu gry (slot może być dłuższy niż żądanie)
    assignedPersonMinutes: assignments.reduce((s, a) => s + a.partySize * (a.servedMinutes ?? toMin(a.endAt) - toMin(a.startAt)), 0),
    bookedSlotPersonMinutes: assignments.reduce((s, a) => s + a.partySize * (toMin(a.endAt) - toMin(a.startAt)), 0),
    servedPersons: assignments.reduce((s, a) => s + a.partySize, 0),
    preferredFacilityHits: assignments.filter((a) => reqs.get(a.requestId)?.preferredFacilityIds.includes(a.facilityId ?? '')).length,
    utilizationExclusive: util.exclusive.ratio,
    utilizationCapacity: util.capacity.ratio,
    unassignedByReason: byReason,
  };
}

/**
 * Odejmuje przydziały od slotów — tak jak backend po udanym hold.
 * EXACT_SLOTS (domyślnie): sloty pozostają całe (hold przyjmuje tylko całe sloty). EXCLUSIVE: usuwa każdy slot
 * kolidujący z [start − bufor, end + bufor) (reguła evaluateSlot); CAPACITY: zmniejsza remainingCapacity slotów
 * nakładających się na [start, end).
 * WINDOWS: wycina przedziały (sloty mogą stać się fragmentami — analiza elastycznej siatki).
 */
export function consume(
  slots: AvailabilitySlot[],
  resources: OptimizerResource[],
  taken: Assignment[],
  mode: 'WINDOWS' | 'EXACT_SLOTS' = 'EXACT_SLOTS',
): AvailabilitySlot[] {
  const resMap = new Map(resources.map((r) => [r.id, r]));
  if (mode === 'EXACT_SLOTS') {
    let out = slots;
    for (const a of taken) {
      const res = resMap.get(a.resourceId);
      if (!res) continue;
      const s = toMin(a.startAt);
      const e = toMin(a.endAt);
      if (res.mode === 'EXCLUSIVE') {
        const b = res.bufferMinutes;
        out = out.filter((sl) => sl.resourceId !== a.resourceId || !(toMin(sl.startAt) < e + b && s - b < toMin(sl.endAt)));
      } else {
        out = out
          .map((sl) =>
            sl.resourceId === a.resourceId && toMin(sl.startAt) < e && s < toMin(sl.endAt)
              ? { ...sl, remainingCapacity: sl.remainingCapacity - a.partySize }
              : sl,
          )
          .filter((sl) => sl.remainingCapacity > 0);
      }
    }
    return out;
  }
  let out = slots;
  for (const a of taken) {
    const res = resMap.get(a.resourceId);
    if (!res) continue;
    const buf = res.mode === 'EXCLUSIVE' ? res.bufferMinutes : 0;
    const s = toMin(a.startAt) - buf;
    const e = toMin(a.endAt) + buf;
    out = out.flatMap((sl) => {
      const ss = toMin(sl.startAt);
      const se = toMin(sl.endAt);
      if (sl.resourceId !== a.resourceId || se <= s || ss >= e) return [sl];
      const parts: AvailabilitySlot[] = [];
      if (ss < s) parts.push({ ...sl, endAt: toIso(s) });
      if (res.mode === 'CAPACITY') {
        parts.push({ ...sl, startAt: toIso(Math.max(ss, s)), endAt: toIso(Math.min(se, e)), remainingCapacity: sl.remainingCapacity - a.partySize });
      }
      if (se > e) parts.push({ ...sl, startAt: toIso(e) });
      return parts;
    });
  }
  return out;
}
