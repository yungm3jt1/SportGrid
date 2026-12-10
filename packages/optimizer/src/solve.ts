import { cmpStr, type Candidate, type PreparedResource, type RequestCandidates } from './candidates.ts';
import { toMin } from './time.ts';
import { AssignmentState } from './state.ts';
import type { Objective } from './types.ts';

/** Rozwiązanie: dla każdego żądania (indeks w input.requests) wybrany kandydat lub null. */
export type Choice = (Candidate | null)[];

export interface SolveOutcome {
  choice: Choice;
  count: number;
  /** Wartość celu głównego (liczba grup lub osobo-minuty). */
  primary: number;
  score: number;
  mode: 'EXACT' | 'HEURISTIC';
  provenOptimal: boolean;
  nodes: number;
}

export interface SolveLimits {
  maxNodes: number;
  timeLimitMs: number;
  exactMaxRequests: number;
  objective: Objective;
  now: () => number;
}

export function primaryOf(c: Candidate, objective: Objective): number {
  return objective === 'PERSON_MINUTES' ? c.party * c.minutes : 1;
}

/** Porządek żądań: najpierw najmniej kandydatów (najtrudniejsze), potem wcześniejsze zgłoszenie, potem ID. */
export function searchOrder(rc: RequestCandidates[]): number[] {
  return rc
    .map((_, i) => i)
    .filter((i) => rc[i]!.candidates.length > 0)
    .sort((a, b) => {
      const A = rc[a]!;
      const B = rc[b]!;
      return (
        A.candidates.length - B.candidates.length ||
        Date.parse(A.request.createdAt) - Date.parse(B.request.createdAt) ||
        cmpStr(A.request.id, B.request.id)
      );
    });
}

interface Value { count: number; primary: number; score: number }

function evaluate(choice: Choice, objective: Objective): Value {
  const v = { count: 0, primary: 0, score: 0 };
  for (const c of choice) if (c) { v.count++; v.primary += primaryOf(c, objective); v.score += c.score; }
  return v;
}

function better(a: Value, b: Value): boolean {
  return a.primary > b.primary || (a.primary === b.primary && a.score > b.score);
}

/** Zachłanny przydział + lokalna poprawa (wymiana jednego blokującego żądania). */
export function greedyWithRepair(rc: RequestCandidates[], prepared: PreparedResource[]): Choice {
  const order = searchOrder(rc);
  const state = new AssignmentState(prepared);
  const choice: Choice = rc.map(() => null);
  for (const i of order) {
    const c = rc[i]!.candidates.find((k) => state.fits(k));
    if (c) { state.add(c); choice[i] = c; }
  }

  // Lokalna poprawa: dla nieprzydzielonego u spróbuj kandydata blokowanego przez dokładnie jedno żądanie b,
  // przenieś b na inną dopuszczalną opcję. Każdy krok zwiększa liczbę przydziałów, więc pętla się kończy.
  let improved = true;
  while (improved) {
    improved = false;
    for (const u of order) {
      if (choice[u]) continue;
      for (const cu of rc[u]!.candidates) {
        const bl = [...new Set(state.blockers(cu))];
        if (bl.length !== 1) continue;
        const b = bl[0]!;
        const old = choice[b]!;
        state.remove(old);
        state.add(cu);
        const alt = rc[b]!.candidates.find((k) => k !== old && state.fits(k));
        if (alt) {
          state.add(alt);
          choice[b] = alt;
          choice[u] = cu;
          improved = true;
          break;
        }
        state.remove(cu);
        state.add(old);
      }
    }
  }
  return choice;
}

/**
 * Branch-and-bound: maksymalizuje leksykograficznie (cel główny, suma score).
 * Zaczyna od rozwiązania heurystycznego; przy przekroczeniu limitu zwraca najlepsze znalezione
 * i NIE deklaruje optymalności.
 */
export function solve(rc: RequestCandidates[], prepared: PreparedResource[], limits: SolveLimits): SolveOutcome {
  const obj = limits.objective;
  const seed = greedyWithRepair(rc, prepared);
  let best = { choice: seed, ...evaluate(seed, obj) };
  const order = searchOrder(rc);

  if (order.length > limits.exactMaxRequests) {
    return { ...best, mode: 'HEURISTIC', provenOptimal: false, nodes: 0 };
  }

  // Ograniczenia górne dla pozostałych żądań: maks. wartość celu i maks. score (kandydaci posortowani po score).
  const n = order.length;
  const suffixPrimary = new Array<number>(n + 1).fill(0);
  const suffixScore = new Array<number>(n + 1).fill(0);
  for (let k = n - 1; k >= 0; k--) {
    const cands = rc[order[k]!]!.candidates;
    suffixPrimary[k] = suffixPrimary[k + 1]! + Math.max(...cands.map((c) => primaryOf(c, obj)));
    suffixScore[k] = suffixScore[k + 1]! + cands[0]!.score;
  }

  const state = new AssignmentState(prepared);
  const current: Choice = rc.map(() => null);
  const t0 = limits.now();
  let nodes = 0;
  let aborted = false;

  const dfs = (k: number, v: Value): void => {
    if (aborted) return;
    nodes++;
    if (nodes > limits.maxNodes || ((nodes & 255) === 0 && limits.now() - t0 > limits.timeLimitMs)) {
      aborted = true;
      return;
    }
    if (k === n) {
      if (better(v, best)) best = { choice: [...current], ...v };
      return;
    }
    const boundPrimary = v.primary + suffixPrimary[k]!;
    const boundScore = v.score + suffixScore[k]!;
    if (boundPrimary < best.primary || (boundPrimary === best.primary && boundScore <= best.score)) return;

    const i = order[k]!;
    for (const c of rc[i]!.candidates) {
      if (!state.fits(c)) continue;
      state.add(c);
      current[i] = c;
      dfs(k + 1, { count: v.count + 1, primary: v.primary + primaryOf(c, obj), score: v.score + c.score });
      current[i] = null;
      state.remove(c);
      if (aborted) return;
    }
    dfs(k + 1, v);
  };
  dfs(0, { count: 0, primary: 0, score: 0 });

  return { ...best, mode: 'EXACT', provenOptimal: !aborted, nodes };
}

/**
 * Baseline FIFO: kolejność zgłoszeń, dla każdego najwcześniejszy dopuszczalny termin, bez lookahead.
 * Korzysta z tych samych kandydatów (te same ograniczenia twarde).
 */
export function fifoBaseline(rc: RequestCandidates[], prepared: PreparedResource[]): Choice {
  const order = rc
    .map((_, i) => i)
    .sort(
      (a, b) =>
        Date.parse(rc[a]!.request.createdAt) - Date.parse(rc[b]!.request.createdAt) ||
        cmpStr(rc[a]!.request.id, rc[b]!.request.id),
    );
  const state = new AssignmentState(prepared);
  const choice: Choice = rc.map(() => null);
  for (const i of order) {
    const byTime = [...rc[i]!.candidates].sort(
      (a, b) => a.start - b.start || cmpStr(prepared[a.resIdx]!.res.id, prepared[b.resIdx]!.res.id),
    );
    const c = byTime.find((k) => state.fits(k));
    if (c) { state.add(c); choice[i] = c; }
  }
  return choice;
}
