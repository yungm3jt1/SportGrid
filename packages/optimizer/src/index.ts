import { buildCandidates, prepareResources, slotModeOf, type PreparedResource, type RequestCandidates } from './candidates.ts';
import { AssignmentState } from './state.ts';
import { fifoBaseline, solve, type Choice } from './solve.ts';
import { toIso } from './time.ts';
import type { Assignment, OptimizerInput, OptimizerResult, Unassigned } from './types.ts';

export * from './types.ts';
export { defaultSportsForKind } from './candidates.ts';
export { aggregateUnmetDemand, computeUtilization } from './report.ts';
export type { UnmetDemandRow, UtilizationReport } from './report.ts';

export const LIMITS = {
  maxRequests: 500,
  maxResources: 200,
  maxSlots: 20_000,
} as const;

/**
 * Czysta, deterministyczna funkcja rekomendacji przydziału.
 * Nie zapisuje niczego — zatwierdzenie musi przejść przez POST /bookings/hold (ponowna kontrola dostępności).
 * Jedynym niedeterministycznym polem wyjścia jest metrics.runtimeMs.
 */
export function recommend(input: OptimizerInput): OptimizerResult {
  const now = input.options?.now ?? (() => performance.now());
  const t0 = now();
  assertInputSize(input);

  const prepared = prepareResources(input);
  const rc = buildCandidates(input, prepared);
  const outcome = solve(rc, prepared, {
    maxNodes: input.options?.maxNodes ?? 200_000,
    timeLimitMs: input.options?.timeLimitMs ?? 500,
    exactMaxRequests: input.options?.exactMaxRequests ?? 60,
    objective: input.options?.objective ?? 'REQUESTS',
    now,
  });
  const baseline = fifoBaseline(rc, prepared);

  const assignments = toAssignments(outcome.choice, rc, prepared);
  const unassigned = toUnassigned(outcome.choice, rc, prepared);

  return {
    assignments,
    unassigned,
    metrics: {
      assignedRequests: outcome.count,
      totalRequests: input.requests.length,
      assignedPersonMinutes: personMinutes(outcome.choice),
      baselineAssignedRequests: baseline.filter(Boolean).length,
      baselineAssignedPersonMinutes: personMinutes(baseline),
      objective: input.options?.objective ?? 'REQUESTS',
      slotMode: slotModeOf(input),
      truncatedRequests: rc.filter((r) => r.truncated > 0).length,
      searchMode: outcome.mode,
      provenOptimal: outcome.provenOptimal,
      nodesExplored: outcome.nodes,
      totalScore: outcome.score,
      runtimeMs: Math.round((now() - t0) * 100) / 100,
    },
  };
}

/** Wynik baseline FIFO w formacie kontraktu — do porównań w UI/raporcie. */
export function recommendFifo(input: OptimizerInput): Pick<OptimizerResult, 'assignments' | 'unassigned'> {
  assertInputSize(input);
  const prepared = prepareResources(input);
  const rc = buildCandidates(input, prepared);
  const choice = fifoBaseline(rc, prepared);
  return { assignments: toAssignments(choice, rc, prepared), unassigned: toUnassigned(choice, rc, prepared, 'FIFO') };
}

function assertInputSize(input: OptimizerInput): void {
  if (input.requests.length > LIMITS.maxRequests) throw new RangeError(`Za dużo żądań (max ${LIMITS.maxRequests}).`);
  if (input.resources.length > LIMITS.maxResources) throw new RangeError(`Za dużo zasobów (max ${LIMITS.maxResources}).`);
  if (input.slots.length > LIMITS.maxSlots) throw new RangeError(`Za dużo slotów (max ${LIMITS.maxSlots}).`);
  const ids = new Set<string>();
  for (const r of input.requests) {
    if (ids.has(r.id)) throw new Error(`Zduplikowane ID żądania: ${r.id}`);
    ids.add(r.id);
  }
}

function personMinutes(choice: Choice): number {
  let sum = 0;
  for (const c of choice) if (c) sum += c.party * c.minutes;
  return sum;
}

function toAssignments(choice: Choice, rc: RequestCandidates[], prepared: PreparedResource[]): Assignment[] {
  const out: Assignment[] = [];
  choice.forEach((c, i) => {
    if (!c) return;
    const res = prepared[c.resIdx]!.res;
    out.push({
      requestId: rc[i]!.request.id,
      resourceId: res.id,
      facilityId: res.facilityId,
      startAt: toIso(c.start),
      endAt: toIso(c.end),
      partySize: c.party,
      score: c.score,
      priceGrosze: c.price,
      servedMinutes: c.minutes,
      reason: c.reason,
    });
  });
  return out;
}

function toUnassigned(choice: Choice, rc: RequestCandidates[], prepared: PreparedResource[], method: 'OPTIMIZER' | 'FIFO' = 'OPTIMIZER'): Unassigned[] {
  // Odtwarzamy stan przydziałów, aby wskazać, które przydzielone żądania blokują najlepszą opcję.
  const state = new AssignmentState(prepared);
  for (const c of choice) if (c) state.add(c);
  const out: Unassigned[] = [];
  rc.forEach((r, i) => {
    if (choice[i]) return;
    if (r.failure) {
      out.push({ requestId: r.request.id, reason: r.failure.reason, message: r.failure.message });
      return;
    }
    const blockers = [...new Set(r.candidates.flatMap((c) => state.blockers(c)))].map((j) => rc[j]!.request.id).sort();
    out.push({
      requestId: r.request.id,
      reason: 'CONFLICT',
      message:
        method === 'FIFO'
          ? `Dopuszczalne terminy (${r.candidates.length}) zajęły wcześniejsze zgłoszenia (FIFO, bez planowania naprzód). Blokujące: ${blockers.join(', ')}.`
          : `Dopuszczalne terminy (${r.candidates.length}) są zajęte przez inne przydziały — wybrano układ obsługujący ` +
            `najwięcej grup. Blokujące: ${blockers.join(', ')}.`,
    });
  });
  return out;
}
