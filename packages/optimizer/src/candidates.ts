import { containing, formatWarsaw, formatZl, mergeIntervals, toMin, type Interval } from './time.ts';
import type {
  DemandRequest,
  FacilityKind,
  OptimizerInput,
  OptimizerResource,
  UnassignedReason,
} from './types.ts';

/**
 * Pomocnik dla adapterów/danych demo: przykładowe sporty dla znanych typów. Algorytm go NIE używa —
 * zgodność wynika wyłącznie z `OptimizerResource.sports`.
 */
export function defaultSportsForKind(kind: FacilityKind): string[] {
  switch (kind) {
    case 'PITCH':
      return ['football', 'running'];
    case 'HALL':
      return ['volleyball', 'basketball', 'futsal', 'badminton', 'handball'];
    case 'POOL':
      return ['swimming'];
    default:
      return [];
  }
}

const norm = (s: string) => s.trim().toUpperCase();

export interface PreparedSlot extends Interval {
  cap: number;
}

export interface PreparedResource {
  res: OptimizerResource;
  sports: Set<string>;
  /** Sloty posortowane po starcie. */
  slots: PreparedSlot[];
  /** Scalone przedziały z remainingCapacity > 0. */
  freeWindows: Interval[];
  /** Scalone okna personelu dla obiektu (tylko gdy requiresStaff). */
  staff: Interval[];
}

export interface Candidate {
  /** Indeks żądania w input.requests. */
  req: number;
  /** Indeks zasobu w tablicy PreparedResource. */
  resIdx: number;
  start: number;
  end: number;
  party: number;
  price: number;
  score: number;
  reason: string;
  /** Minuty faktycznie obsłużone (żądany czas gry) — do osobo-minut; slot może być dłuższy. */
  minutes: number;
}

export interface RequestCandidates {
  request: DemandRequest;
  /** Posortowane malejąco po score, potem start, potem resourceId (deterministycznie). */
  candidates: Candidate[];
  /** Ustawione, gdy brak samodzielnie dopuszczalnych kandydatów. */
  failure?: { reason: UnassignedReason; message: string };
  /** Ile dopuszczalnych kandydatów odcięto limitem maxCandidatesPerRequest (0 = pełny zbiór). */
  truncated: number;
}

export type SlotMode = 'WINDOWS' | 'EXACT_SLOTS';

/** Domyślnie EXACT_SLOTS: kandydat = cały slot z backendu = dokładnie to, co przyjmie POST /bookings/hold. */
export function slotModeOf(input: OptimizerInput): SlotMode {
  return input.options?.slotMode ?? 'EXACT_SLOTS';
}

export interface ScoreWeights {
  base: number;
  preferredBonus: number;
  outsideWindowPerMin: number;
  insideOffsetPer15Min: number;
  /** Punkty kary za każde pełne 1 zł na osobę (koszt na osobę, by nie karać większych grup). */
  pricePerZlPerPerson: number;
  distancePerKm: number;
  fragmentPenalty: number;
  /** EXACT_SLOTS: kara za każde pełne 15 min slotu ponad żądany czas (zajęty, niewykorzystany czas). */
  excessPer15Min: number;
}

export const DEFAULT_WEIGHTS: ScoreWeights = {
  base: 1000,
  preferredBonus: 200,
  outsideWindowPerMin: 2,
  insideOffsetPer15Min: 1,
  pricePerZlPerPerson: 1,
  distancePerKm: 10,
  fragmentPenalty: 15,
  excessPer15Min: 5,
};

export function prepareResources(input: OptimizerInput): PreparedResource[] {
  const staffFor = (res: OptimizerResource): Interval[] =>
    (input.staffWindows ?? [])
      .filter((w) => (w.resourceId ? w.resourceId === res.id : w.facilityId === res.facilityId))
      .map((w) => ({ start: toMin(w.startAt), end: toMin(w.endAt) }));
  const sortedRes = [...input.resources].sort((a, b) => cmpStr(a.id, b.id));
  return sortedRes.map((res) => {
    const slots = input.slots
      .filter((s) => s.resourceId === res.id)
      .map((s) => ({ start: toMin(s.startAt), end: toMin(s.endAt), cap: Math.max(0, s.remainingCapacity) }))
      .filter((s) => s.end > s.start)
      .sort((a, b) => a.start - b.start || a.end - b.end);
    return {
      res,
      sports: new Set((res.sports ?? []).map(norm)),
      slots,
      freeWindows: mergeIntervals(slots.filter((s) => s.cap > 0)),
      staff: res.requiresStaff ? mergeIntervals(staffFor(res)) : [],
    };
  });
}

/** Minimalna pozostała pojemność slotów w [start, end); 0 jeśli jakikolwiek fragment nie jest pokryty. */
export function minCapacity(pr: PreparedResource, start: number, end: number): number {
  let t = start;
  let min = Infinity;
  // Sloty mogą się nakładać — w każdym punkcie bierzemy minimum z pokrywających slotów.
  while (t < end) {
    const covering = pr.slots.filter((s) => s.start <= t && t < s.end);
    if (covering.length === 0) return 0;
    let cap = Infinity;
    let next = end;
    for (const s of covering) {
      cap = Math.min(cap, s.cap);
      next = Math.min(next, s.end);
    }
    for (const s of pr.slots) if (s.start > t && s.start < next) next = s.start;
    min = Math.min(min, cap);
    t = next;
  }
  return min === Infinity ? 0 : min;
}

/** Pojemność w punkcie czasu t (minimum z pokrywających slotów). */
export function capAt(pr: PreparedResource, t: number): number {
  let cap = Infinity;
  for (const s of pr.slots) if (s.start <= t && t < s.end) cap = Math.min(cap, s.cap);
  return cap === Infinity ? 0 : cap;
}

export function priceFor(res: OptimizerResource, durationMinutes: number, party: number): number {
  const perBlock = Math.ceil((res.priceGrossGrosze * durationMinutes) / res.durationMinutes);
  return res.mode === 'CAPACITY' ? perBlock * party : perBlock;
}

interface Stage {
  allowed: number;
  sport: number;
  size: number;
  duration: number;
  /** Najdłuższy slot zgodnego zasobu — do komunikatu o niezgodnej długości. */
  longestSlot: number;
  budget: number;
  anyTime: number;
  inWindow: number;
  capacity: number;
  staff: number;
}

/**
 * Generuje samodzielnie dopuszczalnych kandydatów (bez uwzględniania innych żądań).
 * Filtry idą w stałej kolejności, a licznik etapów pozwala zwrócić rzeczywisty powód odrzucenia.
 */
export function buildCandidates(
  input: OptimizerInput,
  prepared: PreparedResource[],
  weights: ScoreWeights = DEFAULT_WEIGHTS,
): RequestCandidates[] {
  const step = input.options?.stepMinutes ?? 15;
  const exact = slotModeOf(input) === 'EXACT_SLOTS';
  // EXACT_SLOTS: okno żądania obejmuje zwykle kilka slotów, więc domyślnie pełny zbiór (bez cichego odcinania).
  const maxPer = input.options?.maxCandidatesPerRequest ?? (exact ? 500 : 40);
  const fromMin = toMin(input.from);
  const toMinV = toMin(input.to);
  const dist = new Map<string, number>();
  for (const d of input.distances ?? []) dist.set(`${d.requestId}|${d.facilityId}`, d.km);

  return input.requests.map((request, reqIdx) => {
    const validation = validateRequest(request);
    if (validation) return { request, candidates: [], truncated: 0, failure: validation };

    const dur = request.durationMinutes;
    const earliest = toMin(request.earliestStart);
    const latestEnd = toMin(request.latestEnd);
    const flex = Math.max(0, request.flexibilityMinutes);
    const lo = Math.max(earliest - flex, fromMin);
    const hi = Math.min(latestEnd + flex, toMinV) - dur; // ostatni dopuszczalny START
    const preferred = new Set(request.preferredFacilityIds);
    const stage: Stage = { allowed: 0, sport: 0, size: 0, duration: 0, longestSlot: 0, budget: 0, anyTime: 0, inWindow: 0, capacity: 0, staff: 0 };
    const out: Candidate[] = [];
    const allowed = request.allowedResourceIds ? new Set(request.allowedResourceIds) : null;

    prepared.forEach((pr, resIdx) => {
      const res = pr.res;
      if (allowed && !allowed.has(res.id)) return;
      stage.allowed++;
      if (!pr.sports.has(norm(request.requestedSport))) return;
      stage.sport++;
      if (request.partySize > Math.min(res.capacity, res.maxPartySize ?? Infinity)) return;
      stage.size++;
      if (exact) {
        // Rezerwacja = jeden cały slot (hold nie łączy slotów). Slot krótszy niż żądany czas nie obsłuży żądania.
        const longest = pr.slots.reduce((m, s) => Math.max(m, s.end - s.start), 0);
        stage.longestSlot = Math.max(stage.longestSlot, longest);
        if (longest > 0 && longest < dur) return; // brak slotów → diagnoza „brak wolnego czasu”
      }
      stage.duration++;
      // EXACT_SLOTS: rezerwowany jest cały slot, więc i cena za cały slot (ta sama formuła co backend priceFor).
      const price = priceFor(res, exact ? res.durationMinutes : dur, request.partySize);
      if (request.maxPriceGrosze !== undefined && price > request.maxPriceGrosze) return;
      stage.budget++;

      if (exact) {
        for (const s of pr.slots) {
          if (s.cap <= 0 || s.start < fromMin || s.end > toMinV || s.end - s.start < dur) continue;
          stage.anyTime++;
          // gra (dur) zaczyna się na początku slotu i musi zmieścić się w oknie ± elastyczność
          if (s.start < lo || s.start > hi) continue;
          stage.inWindow++;
          const need = res.mode === 'EXCLUSIVE' ? 1 : request.partySize;
          if (minCapacity(pr, s.start, s.end) < need) continue;
          stage.capacity++;
          if (res.requiresStaff && !containing(pr.staff, s.start, s.end)) continue;
          stage.staff++;
          const km = dist.get(`${request.id}|${res.facilityId}`);
          const playEnd = s.start + dur;
          const c = scoreCandidate({ reqIdx, resIdx, pr, request, start: s.start, end: playEnd, price, w: { start: s.start, end: playEnd }, earliest, latestEnd, flex, preferred, km, weights });
          const excess = s.end - playEnd;
          if (excess > 0) {
            c.score = Math.max(1, c.score - weights.excessPer15Min * Math.floor(excess / 15));
            c.reason += `; rezerwacja całego slotu ${s.end - s.start} min (żądano ${dur} min)`;
          }
          out.push({ ...c, end: s.end });
        }
        return;
      }

      for (const w of pr.freeWindows) {
        const wStart = Math.max(w.start, fromMin);
        const wEnd = Math.min(w.end, toMinV);
        if (wEnd - wStart < dur) continue;
        stage.anyTime++;
        const sLo = Math.max(wStart, lo);
        const sHi = Math.min(wEnd - dur, hi);
        if (sLo > sHi) continue;
        for (const start of startPoints(sLo, sHi, step, [earliest, wStart, wEnd - dur])) {
          const end = start + dur;
          stage.inWindow++;
          const need = res.mode === 'EXCLUSIVE' ? 1 : request.partySize;
          if (minCapacity(pr, start, end) < need) continue;
          stage.capacity++;
          if (res.requiresStaff && !containing(pr.staff, start, end)) continue;
          stage.staff++;
          const km = dist.get(`${request.id}|${res.facilityId}`);
          out.push(scoreCandidate({ reqIdx, resIdx, pr, request, start, end, price, w, earliest, latestEnd, flex, preferred, km, weights }));
        }
      }
    });

    out.sort(cmpCandidate(prepared));
    const candidates = out.slice(0, maxPer);
    const truncated = out.length - candidates.length;
    if (candidates.length > 0) return { request, candidates, truncated };
    return { request, candidates, truncated, failure: diagnose(stage, request) };
  });
}

function validateRequest(r: DemandRequest): { reason: UnassignedReason; message: string } | undefined {
  if (!(r.durationMinutes > 0) || !(r.partySize > 0) || !Number.isInteger(r.partySize)) {
    return { reason: 'NO_FEASIBLE_ASSIGNMENT', message: 'Nieprawidłowe żądanie (czas trwania lub liczba osób).' };
  }
  if (toMin(r.latestEnd) - toMin(r.earliestStart) + 2 * Math.max(0, r.flexibilityMinutes) < r.durationMinutes) {
    return { reason: 'OUTSIDE_WINDOW', message: 'Okno czasowe jest krótsze niż czas trwania zajęć.' };
  }
  return undefined;
}

function diagnose(s: Stage, r: DemandRequest): { reason: UnassignedReason; message: string } {
  if (s.allowed === 0) return { reason: 'NO_COMPATIBLE_RESOURCE', message: 'Żaden zasób nie jest dostępny dla tego zgłaszającego (np. obiekt tylko dla zarejestrowanych grup).' };
  if (s.sport === 0) return { reason: 'NO_COMPATIBLE_RESOURCE', message: `Żaden obiekt nie obsługuje sportu „${r.requestedSport}”.` };
  if (s.size === 0) return { reason: 'CAPACITY', message: `Grupa ${r.partySize} os. przekracza limit każdego zgodnego zasobu (bez dzielenia grupy).` };
  if (s.duration === 0) {
    return {
      reason: 'NO_COMPATIBLE_RESOURCE',
      message: s.longestSlot > 0
        ? `Zgodne zasoby mają sloty ${s.longestSlot} min — krótsze niż żądane ${r.durationMinutes} min (rezerwacja = jeden slot).`
        : 'Brak wolnych slotów na zgodnych zasobach w analizowanym zakresie.',
    };
  }
  if (s.budget === 0) return { reason: 'BUDGET', message: 'Każdy zgodny zasób przekracza limit ceny.' };
  if (s.anyTime === 0) return { reason: 'NO_FEASIBLE_ASSIGNMENT', message: 'Brak wolnego czasu na zgodnych zasobach w analizowanym zakresie.' };
  if (s.inWindow === 0) return { reason: 'OUTSIDE_WINDOW', message: 'Wolne terminy istnieją, ale poza oknem czasowym i dopuszczalną elastycznością.' };
  if (s.capacity === 0) return { reason: 'CAPACITY', message: 'W oknie czasowym brak wystarczającej liczby wolnych miejsc.' };
  return { reason: 'NO_FEASIBLE_ASSIGNMENT', message: 'Brak dostępnego personelu (np. ratownika) w oknie czasowym.' };
}

function startPoints(lo: number, hi: number, step: number, extra: number[]): number[] {
  const set = new Set<number>([lo, hi]);
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) set.add(t);
  for (const e of extra) if (e >= lo && e <= hi) set.add(e);
  return [...set].sort((a, b) => a - b);
}

interface ScoreArgs {
  reqIdx: number;
  resIdx: number;
  pr: PreparedResource;
  request: DemandRequest;
  start: number;
  end: number;
  price: number;
  w: Interval;
  earliest: number;
  latestEnd: number;
  flex: number;
  preferred: Set<string>;
  km: number | undefined;
  weights: ScoreWeights;
}

function scoreCandidate(a: ScoreArgs): Candidate {
  const { pr, request, start, end, price, w, earliest, latestEnd, flex, preferred, km, weights: W } = a;
  const res = pr.res;
  const isPreferred = preferred.has(res.facilityId);
  const outside = Math.max(0, earliest - start) + Math.max(0, end - latestEnd);
  const insideOffset = Math.max(0, start - earliest);
  let fragments = 0;
  if (res.mode === 'EXCLUSIVE') {
    const before = start - w.start;
    const after = w.end - end;
    if (before > 0 && before < res.durationMinutes) fragments++;
    if (after > 0 && after < res.durationMinutes) fragments++;
  }
  const raw =
    W.base +
    (isPreferred ? W.preferredBonus : 0) -
    W.outsideWindowPerMin * outside -
    W.insideOffsetPer15Min * Math.floor(insideOffset / 15) -
    W.pricePerZlPerPerson * Math.floor(price / request.partySize / 100) -
    Math.round(W.distancePerKm * (km ?? 0)) -
    W.fragmentPenalty * fragments;
  const score = Math.max(1, raw);

  const parts: string[] = [];
  if (preferred.size === 0) parts.push('Brak preferencji obiektu');
  else parts.push(isPreferred ? 'Preferowany obiekt' : 'Obiekt alternatywny (preferowany zajęty lub niezgodny)');
  parts.push(`${formatWarsaw(start)}–${formatWarsaw(end).slice(-5)}`);
  parts.push(outside > 0 ? `przesunięcie ${outside} min poza okno (dozwolone ±${flex} min)` : 'w oknie czasowym');
  parts.push(`koszt ${formatZl(price)} (${formatZl(Math.round(price / request.partySize))}/os.)`);
  if (km !== undefined) parts.push(`dystans ${km} km (dane fikcyjne)`);
  if (res.mode === 'CAPACITY') parts.push('zasób współdzielony (limit miejsc)');
  if (fragments > 0) parts.push('zostawia krótką lukę w grafiku');

  return { req: a.reqIdx, resIdx: a.resIdx, start, end, party: request.partySize, price, score, reason: parts.join('; '), minutes: request.durationMinutes };
}

export function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function cmpCandidate(prepared: PreparedResource[]) {
  return (a: Candidate, b: Candidate) =>
    b.score - a.score || a.start - b.start || cmpStr(prepared[a.resIdx]!.res.id, prepared[b.resIdx]!.res.id);
}
