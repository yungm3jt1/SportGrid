import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { recommend, recommendFifo, computeUtilization, aggregateUnmetDemand, LIMITS } from '../src/index.ts';
import type { DemandRequest, OptimizerInput, OptimizerResource } from '../src/types.ts';
import { FIXTURES, flexibleVsFixed, poolCapacity, scenarioC, timeShift } from '../fixtures/index.ts';
import { at, grid, RESOURCES as R } from '../fixtures/common.ts';
import { assertValid, deepFreeze, oracle, rng, stripRuntime } from './helpers.ts';

const base = { from: at('16:00'), to: at('22:00') };
let n = 0;
function r(p: Partial<DemandRequest> & Pick<DemandRequest, 'id'>): DemandRequest {
  n++;
  return {
    requestedSport: 'football',
    earliestStart: at('17:00'),
    latestEnd: at('18:00'),
    durationMinutes: 60,
    partySize: 10,
    preferredFacilityIds: [],
    flexibilityMinutes: 0,
    createdAt: new Date(Date.UTC(2026, 11, 1, 12, 0, 0, n)).toISOString(),
    ...p,
  };
}
const pitchSlot = (from: string, to: string, resourceId = 'pitch-01-field') => ({ resourceId, startAt: at(from), endAt: at(to), remainingCapacity: 1 });
const byId = (res: ReturnType<typeof recommend>, id: string) => ({
  a: res.assignments.find((x) => x.requestId === id),
  u: res.unassigned.find((x) => x.requestId === id),
});

describe('fixture: alokacja wygrywa z FIFO (wyniki obliczane, nie hardcode)', () => {
  for (const f of [flexibleVsFixed, timeShift, poolCapacity]) {
    it(`${f.name}: więcej grup niż FIFO, wynik = wyrocznia, ograniczenia spełnione`, () => {
      const res = recommend(f.input);
      assertValid(f.input, res);
      const fifo = recommendFifo(f.input);
      assertValid(f.input, { ...fifo, metrics: { ...res.metrics, assignedRequests: fifo.assignments.length, totalScore: fifo.assignments.reduce((s, a) => s + a.score, 0) } });
      assert.ok(res.metrics.assignedRequests > res.metrics.baselineAssignedRequests!, 'alokacja > FIFO');
      assert.equal(res.metrics.baselineAssignedRequests, fifo.assignments.length);
      const best = oracle(f.input);
      assert.equal(res.metrics.assignedRequests, best.count);
      assert.equal(res.metrics.totalScore, best.score);
      assert.equal(res.metrics.provenOptimal, true);
    });
  }

  it('scenario-c: każdy typ powodu odpowiada rzeczywistemu filtrowi', () => {
    const res = recommend(scenarioC.input);
    assertValid(scenarioC.input, res);
    const reasons = Object.fromEntries(res.unassigned.map((u) => [u.requestId, u.reason]));
    assert.deepEqual(reasons, {
      'c-swim-evening': 'NO_FEASIBLE_ASSIGNMENT', // brak ratownika po 19:00
      'c-swim-long': 'NO_COMPATIBLE_RESOURCE', // sesje 60 min < żądane 90 min
      'c-handball-big': 'CAPACITY',
      'c-tennis': 'NO_COMPATIBLE_RESOURCE',
      'c-budget': 'BUDGET',
      'c-morning': 'OUTSIDE_WINDOW',
    });
    assert.equal(res.metrics.assignedRequests, oracle(scenarioC.input).count);
    assert.ok(res.metrics.assignedRequests >= res.metrics.baselineAssignedRequests!);
    // Preferowany obiekt zajęty → wyjaśnienie wskazuje alternatywę.
    assert.match(byId(res, 'c-oldboys').a!.reason, /alternatywny/);
  });

  it('wszystkie fixture: wynik deterministyczny i wejście nie jest modyfikowane', () => {
    for (const f of FIXTURES) {
      const frozen = deepFreeze(structuredClone(f.input));
      const a = recommend(frozen);
      const b = recommend(frozen);
      assert.deepEqual(stripRuntime(a), stripRuntime(b));
    }
  });
});

describe('ograniczenia twarde', () => {
  it('brak rozwiązania: brak wolnych slotów', () => {
    const input: OptimizerInput = { ...base, resources: [R['pitch-01-field']!], slots: [], requests: [r({ id: 'x' })] };
    const res = recommend(input);
    assert.equal(res.assignments.length, 0);
    assert.deepEqual(res.unassigned.map((u) => u.reason), ['NO_FEASIBLE_ASSIGNMENT']);
  });

  it('konflikt EXCLUSIVE: dwie grupy, jeden slot → jedna CONFLICT ze wskazaniem blokującego', () => {
    const input: OptimizerInput = { ...base, resources: [R['pitch-01-field']!], slots: [pitchSlot('17:00', '18:00')], requests: [r({ id: 'first' }), r({ id: 'second' })] };
    const res = recommend(input);
    assertValid(input, res);
    assert.equal(res.assignments.length, 1);
    assert.equal(res.unassigned[0]!.reason, 'CONFLICT');
    assert.match(res.unassigned[0]!.message!, /first/);
  });

  it('pojemność współdzielona CAPACITY: 10+15 mieści się w 30, kolejne 10 nie', () => {
    const input: OptimizerInput = {
      ...base,
      resources: [R['pool-01-open']!],
      slots: [{ resourceId: 'pool-01-open', startAt: at('17:00'), endAt: at('18:00'), remainingCapacity: 30 }],
      staffWindows: [{ facilityId: 'pool-01', startAt: at('16:00'), endAt: at('20:00') }],
      requests: [
        r({ id: 'a', requestedSport: 'swimming', partySize: 10 }),
        r({ id: 'b', requestedSport: 'swimming', partySize: 15 }),
        r({ id: 'c', requestedSport: 'swimming', partySize: 10 }),
      ],
    };
    const res = recommend(input);
    assertValid(input, res);
    assert.equal(res.assignments.length, 2);
    // Równy koszt na osobę → równy score → tie-break: wcześniejsze zgłoszenia (a, b).
    assert.deepEqual(res.assignments.map((a) => a.requestId), ['a', 'b']);
    assert.equal(res.unassigned[0]!.reason, 'CONFLICT');
  });

  it('cel PERSON_MINUTES wybiera więcej osobo-minut zamiast więcej grup', () => {
    const input: OptimizerInput = {
      ...base,
      resources: [R['pool-01-open']!],
      slots: [{ resourceId: 'pool-01-open', startAt: at('17:00'), endAt: at('18:00'), remainingCapacity: 30 }],
      staffWindows: [{ facilityId: 'pool-01', startAt: at('16:00'), endAt: at('20:00') }],
      requests: [
        r({ id: 's1', requestedSport: 'swimming', partySize: 10 }),
        r({ id: 's2', requestedSport: 'swimming', partySize: 10 }),
        r({ id: 'big', requestedSport: 'swimming', partySize: 25 }),
      ],
    };
    const byReq = recommend(input);
    assert.equal(byReq.metrics.assignedRequests, 2);
    assert.equal(byReq.metrics.assignedPersonMinutes, 1200);
    const byPm = recommend({ ...input, options: { objective: 'PERSON_MINUTES' } });
    assertValid(input, byPm);
    assert.deepEqual(byPm.assignments.map((a) => a.requestId), ['big']);
    assert.equal(byPm.metrics.assignedPersonMinutes, 1500);
    assert.equal(byPm.metrics.objective, 'PERSON_MINUTES');
  });

  it('pozostała pojemność ze slotu (istniejące rezerwacje) jest respektowana', () => {
    const input: OptimizerInput = {
      ...base,
      resources: [R['pool-01-open']!],
      slots: [{ resourceId: 'pool-01-open', startAt: at('17:00'), endAt: at('18:00'), remainingCapacity: 8 }],
      staffWindows: [{ facilityId: 'pool-01', startAt: at('16:00'), endAt: at('20:00') }],
      requests: [r({ id: 'a', requestedSport: 'swimming', partySize: 10 })],
    };
    assert.equal(recommend(input).unassigned[0]!.reason, 'CAPACITY');
  });

  it('zbyt duża grupa → CAPACITY, bez dzielenia', () => {
    const input: OptimizerInput = { ...base, resources: [R['hall-02-main']!], slots: [pitchSlot('17:00', '18:00', 'hall-02-main')], requests: [r({ id: 'big', requestedSport: 'volleyball', partySize: 15 })] };
    const res = recommend(input);
    assert.equal(res.unassigned[0]!.reason, 'CAPACITY');
  });

  it('brak ratownika → basen niedostępny (również gdy brak staffWindows)', () => {
    const slots = grid(R['pool-01-open']!, '17:00', '19:00');
    const requests = [r({ id: 's', requestedSport: 'swimming', partySize: 5 })];
    const noStaff = recommend({ ...base, resources: [R['pool-01-open']!], slots, requests });
    assert.equal(noStaff.unassigned[0]!.reason, 'NO_FEASIBLE_ASSIGNMENT');
    assert.match(noStaff.unassigned[0]!.message!, /ratownik/);
    const partialStaff = recommend({ ...base, resources: [R['pool-01-open']!], slots, requests, staffWindows: [{ facilityId: 'pool-01', startAt: at('17:30'), endAt: at('19:00') }] });
    assert.equal(partialStaff.unassigned[0]!.reason, 'NO_FEASIBLE_ASSIGNMENT');
    const ok = recommend({ ...base, resources: [R['pool-01-open']!], slots, requests, staffWindows: [{ facilityId: 'pool-01', startAt: at('17:00'), endAt: at('18:00') }] });
    assert.equal(ok.assignments.length, 1);
  });

  it('bufor: 2×60 min w oknie 120 min nie mieści się z buforem 15, mieści się bez bufora', () => {
    const reqs = [
      r({ id: 'p1', earliestStart: at('17:00'), latestEnd: at('19:00') }),
      r({ id: 'p2', earliestStart: at('17:00'), latestEnd: at('19:00') }),
    ];
    const withBuf: OptimizerInput = { ...base, resources: [R['pitch-01-field']!], slots: [pitchSlot('17:00', '19:00')], requests: reqs, options: { slotMode: 'WINDOWS' } };
    const a = recommend(withBuf);
    assertValid(withBuf, a);
    assert.equal(a.assignments.length, 1);
    const noBuf: OptimizerInput = { ...withBuf, resources: [{ ...R['pitch-01-field']!, bufferMinutes: 0 }] };
    const b = recommend(noBuf);
    assertValid(noBuf, b);
    assert.equal(b.assignments.length, 2);
  });

  it('elastyczność: bez niej OUTSIDE_WINDOW, z nią przydział z opisem przesunięcia', () => {
    const slots = [pitchSlot('19:00', '20:00')];
    const strict = recommend({ ...base, resources: [R['pitch-01-field']!], slots, requests: [r({ id: 'x', earliestStart: at('18:00'), latestEnd: at('19:00') })] });
    assert.equal(strict.unassigned[0]!.reason, 'OUTSIDE_WINDOW');
    const flex = recommend({ ...base, resources: [R['pitch-01-field']!], slots, requests: [r({ id: 'x', earliestStart: at('18:00'), latestEnd: at('19:00'), flexibilityMinutes: 60 })] });
    assert.equal(flex.assignments[0]!.startAt, at('19:00'));
    assert.match(flex.assignments[0]!.reason, /przesunięcie 60 min/);
  });

  it('latestEnd to koniec gry, nie ostatni start', () => {
    const input: OptimizerInput = { ...base, resources: [R['pitch-01-field']!], slots: [pitchSlot('17:30', '19:00')], requests: [r({ id: 'x', earliestStart: at('17:00'), latestEnd: at('18:00') })] };
    assert.equal(recommend(input).unassigned[0]!.reason, 'OUTSIDE_WINDOW');
  });

  it('niezgodny sport i budżet', () => {
    const input: OptimizerInput = {
      ...base,
      resources: [R['pitch-01-field']!],
      slots: [pitchSlot('17:00', '18:00'), pitchSlot('18:15', '19:15')],
      requests: [r({ id: 'tennis', requestedSport: 'tennis' }), r({ id: 'cheap', maxPriceGrosze: 11999 }), r({ id: 'exact', maxPriceGrosze: 12000, earliestStart: at('18:15'), latestEnd: at('19:15') })],
    };
    const res = recommend(input);
    assert.equal(byId(res, 'tennis').u!.reason, 'NO_COMPATIBLE_RESOURCE');
    assert.equal(byId(res, 'cheap').u!.reason, 'BUDGET');
    assert.equal(byId(res, 'exact').a!.priceGrosze, 12000);
  });

  it('WINDOWS: sloty stykające się są scalane, a sport z `sports` zasobu nadpisuje domyślny', () => {
    const res: OptimizerResource = { ...R['hall-01-main']!, sports: ['tennis'] };
    const input: OptimizerInput = {
      ...base,
      resources: [res],
      slots: [pitchSlot('17:00', '17:30', res.id), pitchSlot('17:30', '18:00', res.id)],
      requests: [r({ id: 't', requestedSport: 'tennis', partySize: 4 }), r({ id: 'v', requestedSport: 'volleyball', partySize: 4 })],
      options: { slotMode: 'WINDOWS' },
    };
    const out = recommend(input);
    assert.equal(byId(out, 't').a!.startAt, at('17:00'));
    assert.equal(byId(out, 'v').u!.reason, 'NO_COMPATIBLE_RESOURCE');
  });

  it('nieprawidłowe i zbyt duże wejście', () => {
    assert.throws(() => recommend({ ...base, resources: [], slots: [], requests: [r({ id: 'd' }), r({ id: 'd' })] }), /Zduplikowane/);
    const many = Array.from({ length: LIMITS.maxRequests + 1 }, (_, i) => r({ id: `m${i}` }));
    assert.throws(() => recommend({ ...base, resources: [], slots: [], requests: many }), RangeError);
    const bad = recommend({ ...base, resources: [R['pitch-01-field']!], slots: [pitchSlot('17:00', '18:00')], requests: [r({ id: 'z', partySize: 0 })] });
    assert.equal(bad.unassigned[0]!.reason, 'NO_FEASIBLE_ASSIGNMENT');
  });
});

describe('tie-break i determinizm', () => {
  it('przy równym wyniku wygrywa wcześniejsze zgłoszenie, niezależnie od kolejności w tablicy', () => {
    const early = r({ id: 'zzz-early' });
    const late = r({ id: 'aaa-late' });
    const mk = (reqs: DemandRequest[]): OptimizerInput => ({ ...base, resources: [R['pitch-01-field']!], slots: [pitchSlot('17:00', '18:00')], requests: reqs });
    const x = recommend(mk([early, late]));
    const y = recommend(mk([late, early]));
    assert.equal(x.assignments[0]!.requestId, 'zzz-early');
    assert.equal(y.assignments[0]!.requestId, 'zzz-early');
  });

  it('przy równym createdAt rozstrzyga stabilne ID', () => {
    const t = '2026-12-01T12:00:00.000Z';
    const a = r({ id: 'b-id', createdAt: t });
    const b = r({ id: 'a-id', createdAt: t });
    const res = recommend({ ...base, resources: [R['pitch-01-field']!], slots: [pitchSlot('17:00', '18:00')], requests: [a, b] });
    assert.equal(res.assignments[0]!.requestId, 'a-id');
  });
});

describe('wyrocznia wyczerpująca na losowych małych instancjach', () => {
  it('B&B = optimum (count, score) dla 60 losowych instancji', () => {
    const resources = [R['pitch-01-field']!, R['pitch-02-field']!, R['hall-01-main']!, R['pool-01-open']!];
    const sports = ['football', 'volleyball', 'swimming'];
    for (let seed = 1; seed <= 60; seed++) {
      const rand = rng(seed);
      const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)]!;
      const hour = () => 17 + Math.floor(rand() * 3);
      const slots = resources.flatMap((res) => {
        const s = hour();
        return [{ resourceId: res.id, startAt: at(`${s}:00`), endAt: at(`${s + 1 + Math.floor(rand() * 2)}:00`), remainingCapacity: res.mode === 'CAPACITY' ? 10 + Math.floor(rand() * 20) : 1 }];
      });
      const requests = Array.from({ length: 2 + Math.floor(rand() * 4) }, (_, i) => {
        const s = hour();
        return r({
          id: `s${seed}-r${i}`,
          requestedSport: pick(sports),
          earliestStart: at(`${s}:00`),
          latestEnd: at(`${Math.min(21, s + 1 + Math.floor(rand() * 2))}:00`),
          partySize: 4 + Math.floor(rand() * 14),
          flexibilityMinutes: pick([0, 0, 30, 60]),
          preferredFacilityIds: rand() < 0.5 ? [pick(resources).facilityId] : [],
        });
      });
      const input: OptimizerInput = {
        ...base,
        resources,
        slots,
        requests,
        staffWindows: [{ facilityId: 'pool-01', startAt: at('16:00'), endAt: at('22:00') }],
        options: { maxCandidatesPerRequest: 6 },
      };
      const res = recommend(input);
      assertValid(input, res);
      const best = oracle(input);
      assert.deepEqual({ count: res.metrics.assignedRequests, score: res.metrics.totalScore }, best, `seed ${seed}`);
      assert.ok(res.metrics.assignedRequests >= res.metrics.baselineAssignedRequests!, `seed ${seed}: >= FIFO`);
    }
  });
});

describe('limity czasu i węzłów', () => {
  const big = (): OptimizerInput => {
    const rand = rng(42);
    const resources = [R['pitch-01-field']!, R['pitch-02-field']!];
    return {
      ...base,
      resources,
      slots: resources.map((res) => pitchSlot('16:00', '22:00', res.id)),
      options: { slotMode: 'WINDOWS' },
      requests: Array.from({ length: 40 }, (_, i) => {
        const s = 16 + Math.floor(rand() * 5);
        return r({ id: `b${String(i).padStart(2, '0')}`, earliestStart: at(`${s}:00`), latestEnd: at('22:00'), flexibilityMinutes: 0, partySize: 10 });
      }),
    };
  };

  it('limit węzłów → najlepszy znaleziony wynik, bez deklaracji optimum', () => {
    const input = { ...big(), options: { slotMode: 'WINDOWS' as const, maxNodes: 50 } };
    const res = recommend(input);
    assertValid(input, res);
    assert.equal(res.metrics.searchMode, 'EXACT');
    assert.equal(res.metrics.provenOptimal, false);
    assert.ok(res.metrics.assignedRequests > 0);
  });

  it('limit czasu (kontrolowany zegar) przerywa przeszukiwanie', () => {
    let clock = 0;
    const input = { ...big(), options: { slotMode: 'WINDOWS' as const, timeLimitMs: 10, now: () => (clock += 1) } };
    const res = recommend(input);
    assertValid(input, res);
    assert.equal(res.metrics.provenOptimal, false);
  });

  it('powyżej exactMaxRequests tryb HEURISTIC, wciąż poprawny i ≥ FIFO', () => {
    const input = { ...big(), options: { slotMode: 'WINDOWS' as const, exactMaxRequests: 10 } };
    const res = recommend(input);
    assertValid(input, res);
    assert.equal(res.metrics.searchMode, 'HEURISTIC');
    assert.equal(res.metrics.provenOptimal, false);
    assert.ok(res.metrics.assignedRequests >= res.metrics.baselineAssignedRequests!);
  });

  it('rzeczywisty runtime na 5 obiektach i 40 żądaniach mieści się w budżecie', () => {
    const input = big();
    const t = performance.now();
    recommend(input);
    assert.ok(performance.now() - t < 3000);
  });
});

describe('raporty', () => {
  it('utilization: oddzielne mianowniki EXCLUSIVE i CAPACITY', () => {
    const res = recommend(poolCapacity.input);
    const u = computeUtilization(poolCapacity.input, res.assignments);
    assert.equal(u.capacity.available, 30 * 120);
    assert.equal(u.capacity.used, 20 * 60 + 15 * 60 + 15 * 60);
    assert.equal(u.exclusive.available, 0);
    const t = computeUtilization(timeShift.input, recommend(timeShift.input).assignments);
    assert.equal(t.exclusive.available, 180); // 3 sloty × 60 min
    assert.equal(t.exclusive.used, 180);
  });

  it('niezaspokojony popyt agreguje po sporcie/godzinie/obiekcie', () => {
    const res = recommend(scenarioC.input);
    const rows = aggregateUnmetDemand(scenarioC.input, res);
    assert.equal(rows.reduce((s, x) => s + x.requests, 0), res.unassigned.length);
    assert.equal(rows[0]!.sport, 'handball');
  });
});
