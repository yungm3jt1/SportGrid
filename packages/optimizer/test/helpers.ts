import assert from 'node:assert/strict';
import { buildCandidates, prepareResources } from '../src/candidates.ts';
import { AssignmentState } from '../src/state.ts';
import type { Candidate } from '../src/candidates.ts';
import type { OptimizerInput, OptimizerResult } from '../src/types.ts';

const ms = (iso: string) => Date.parse(iso);

/**
 * Niezależny walidator wyniku — NIE korzysta z AssignmentState. Sprawdza każde ograniczenie twarde
 * bezpośrednio na danych wejściowych.
 */
export function assertValid(input: OptimizerInput, result: OptimizerResult): void {
  const reqs = new Map(input.requests.map((r) => [r.id, r]));
  const resMap = new Map(input.resources.map((r) => [r.id, r]));
  const seen = new Set<string>();
  const MIN = 60_000;

  for (const a of result.assignments) {
    assert.ok(!seen.has(a.requestId), `żądanie ${a.requestId} przydzielone dwa razy`);
    seen.add(a.requestId);
    const r = reqs.get(a.requestId)!;
    const res = resMap.get(a.resourceId)!;
    assert.ok(r && res, 'nieznane ID');
    const s = ms(a.startAt);
    const e = ms(a.endAt);
    const exact = (input.options?.slotMode ?? 'EXACT_SLOTS') === 'EXACT_SLOTS';
    if (exact) {
      // Rezerwowalność: przydział = dokładnie jeden slot z wejścia (to przyjmuje POST /bookings/hold).
      assert.ok(
        input.slots.some((sl) => sl.resourceId === a.resourceId && ms(sl.startAt) === s && ms(sl.endAt) === e),
        `${a.requestId}: przydział nie jest slotem z wejścia`,
      );
      assert.ok(e - s >= r.durationMinutes * MIN, 'slot krótszy niż żądany czas');
      assert.equal(a.servedMinutes, r.durationMinutes, 'servedMinutes');
    } else {
      assert.equal(e - s, r.durationMinutes * MIN, 'długość');
    }
    assert.equal(a.partySize, r.partySize, 'grupa nie może być dzielona');
    assert.ok((res.sports ?? []).some((x) => x.toUpperCase() === r.requestedSport.toUpperCase()), 'sport');
    assert.ok(r.partySize <= Math.min(res.capacity, res.maxPartySize ?? Infinity), 'pojemność zasobu');
    const flex = r.flexibilityMinutes * MIN;
    // okno dotyczy żądanego czasu gry [s, s + dur) — slot może być dłuższy
    assert.ok(s >= ms(r.earliestStart) - flex && s + r.durationMinutes * MIN <= ms(r.latestEnd) + flex, `okno ${a.requestId}`);
    assert.ok(s >= ms(input.from) && e <= ms(input.to), 'zakres analizy');
    if (r.maxPriceGrosze !== undefined) assert.ok(a.priceGrosze! <= r.maxPriceGrosze, 'budżet');
    if (res.requiresStaff) {
      assert.ok(
        (input.staffWindows ?? []).some((w) => (w.resourceId ? w.resourceId === res.id : w.facilityId === res.facilityId) && ms(w.startAt) <= s && e <= ms(w.endAt)),
        'personel',
      );
    }
    // Pokrycie slotami minuta po minucie (wystarczająco dla małych fixture).
    for (let t = s; t < e; t += MIN) {
      const cover = input.slots.filter((sl) => sl.resourceId === res.id && ms(sl.startAt) <= t && t < ms(sl.endAt));
      assert.ok(cover.length > 0, `brak slotu ${a.requestId} @ ${new Date(t).toISOString()}`);
      const cap = Math.min(...cover.map((c) => c.remainingCapacity));
      const load = result.assignments
        .filter((b) => b.resourceId === res.id && ms(b.startAt) <= t && t < ms(b.endAt))
        .reduce((sum, b) => sum + (res.mode === 'EXCLUSIVE' ? 1 : b.partySize), 0);
      assert.ok(load <= (res.mode === 'EXCLUSIVE' ? Math.min(1, cap) : cap), `pojemność ${res.id} @ ${new Date(t).toISOString()}`);
    }
    if (res.mode === 'EXCLUSIVE') {
      for (const b of result.assignments) {
        if (b === a || b.resourceId !== res.id) continue;
        const buf = res.bufferMinutes * MIN;
        assert.ok(!(s < ms(b.endAt) + buf && ms(b.startAt) < e + buf), `konflikt/bufor ${a.requestId} vs ${b.requestId}`);
      }
    }
  }
  assert.equal(result.assignments.length + result.unassigned.length, input.requests.length, 'każde żądanie ma wynik');
  assert.equal(result.metrics.assignedRequests, result.assignments.length);
  assert.equal(result.metrics.totalScore, result.assignments.reduce((s, a) => s + a.score, 0));
}

/** Wyczerpująca wyrocznia: najlepsze (count, score) po wszystkich kombinacjach kandydatów. */
export function oracle(input: OptimizerInput): { count: number; score: number } {
  const prepared = prepareResources(input);
  const rc = buildCandidates(input, prepared);
  const state = new AssignmentState(prepared);
  let best = { count: 0, score: 0 };
  const rec = (i: number, count: number, score: number) => {
    if (i === rc.length) {
      if (count > best.count || (count === best.count && score > best.score)) best = { count, score };
      return;
    }
    rec(i + 1, count, score);
    for (const c of rc[i]!.candidates as Candidate[]) {
      if (!state.fits(c)) continue;
      state.add(c);
      rec(i + 1, count + 1, score + c.score);
      state.remove(c);
    }
  };
  rec(0, 0, 0);
  return best;
}

/** Deterministyczny PRNG (mulberry32). */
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

export function stripRuntime(r: OptimizerResult) {
  return { ...r, metrics: { ...r.metrics, runtimeMs: 0 } };
}

export function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}
