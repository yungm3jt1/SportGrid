import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { consume, runBenchmark, SYNTHETIC_LABEL } from '../src/benchmark.ts';
import { generateSynthetic } from '../fixtures/synthetic.ts';
import { RESOURCES as R, at, grid } from '../fixtures/common.ts';

const mk = (resourceId: string, s: string, e: string, partySize: number) => ({ requestId: 'x', resourceId, startAt: at(s), endAt: at(e), partySize, score: 1, reason: '' });

describe('benchmark', () => {
  it('generator syntetyczny jest deterministyczny (stały seed)', () => {
    assert.deepEqual(generateSynthetic({ days: 5 }), generateSynthetic({ days: 5 }));
    assert.notDeepEqual(generateSynthetic({ days: 5, seed: 1 }).requests, generateSynthetic({ days: 5, seed: 2 }).requests);
  });

  it('raport: etykieta danych syntetycznych, identyczne mianowniki, wynik deterministyczny', () => {
    const input = generateSynthetic({ days: 7 });
    const clock = () => 0;
    const a = runBenchmark(input, 'test', clock);
    const b = runBenchmark(input, 'test', clock);
    assert.deepEqual(a, b);
    assert.equal(a.label, SYNTHETIC_LABEL);
    assert.equal(a.optimizer.totalRequests, a.fifo.totalRequests);
    assert.equal(a.optimizer.totalRequests, input.requests.length);
    assert.ok(a.optimizer.assignedRequests >= a.fifo.assignedRequests);
  });

  it('raport: identyczne zbiory kandydatów, tryb EXACT_SLOTS, brak odcięć, czasy obu metod', () => {
    const rep = runBenchmark(generateSynthetic({ days: 7 }), 'test');
    assert.equal(rep.conditions.slotMode, 'EXACT_SLOTS');
    assert.equal(rep.conditions.candidateSetsIdentical, true);
    assert.equal(rep.conditions.truncatedRequests, 0);
    assert.ok(rep.conditions.candidatePairs > 0);
    assert.equal(typeof rep.fifo.runtimeMs, 'number');
  });

  it('consume WINDOWS: EXCLUSIVE wycina przedział z buforem, CAPACITY zmniejsza pojemność', () => {
    const slots = [
      { resourceId: 'pitch-01-field', startAt: at('17:00'), endAt: at('20:00'), remainingCapacity: 1 },
      { resourceId: 'pool-01-open', startAt: at('17:00'), endAt: at('19:00'), remainingCapacity: 30 },
    ];
    const out = consume(slots, [R['pitch-01-field']!, R['pool-01-open']!], [mk('pitch-01-field', '18:00', '19:00', 10), mk('pool-01-open', '17:30', '18:30', 12)], 'WINDOWS');
    const pitch = out.filter((s) => s.resourceId === 'pitch-01-field').map((s) => [s.startAt, s.endAt]);
    assert.deepEqual(pitch, [[at('17:00'), at('17:45')], [at('19:15'), at('20:00')]]);
    const pool = out.filter((s) => s.resourceId === 'pool-01-open').map((s) => [s.startAt, s.endAt, s.remainingCapacity]);
    assert.deepEqual(pool, [[at('17:00'), at('17:30'), 30], [at('17:30'), at('18:30'), 18], [at('18:30'), at('19:00'), 30]]);
  });

  it('consume EXACT_SLOTS: sloty zostają całe — usuwa kolidujące (z buforem), CAPACITY zmniejsza pojemność', () => {
    const pitch = R['pitch-01-field']!; // 60 min, bufor 15
    // drugie okno zaczyna się 5 min po końcu pierwszego slotu → slot bliżej niż bufor
    const slots = [...grid(pitch, '17:00', '18:00'), ...grid(pitch, '18:05', '19:05'), ...grid(pitch, '19:30', '20:30'), ...grid(R['pool-01-open']!, '17:00', '19:00')];
    const out = consume(slots, [pitch, R['pool-01-open']!], [mk(pitch.id, '17:00', '18:00', 10), mk('pool-01-open', '17:00', '18:00', 12)]);
    assert.deepEqual(out.filter((s) => s.resourceId === pitch.id).map((s) => s.startAt), [at('19:30')]);
    assert.deepEqual(
      out.filter((s) => s.resourceId === 'pool-01-open').map((s) => [s.startAt, s.endAt, s.remainingCapacity]),
      [[at('17:00'), at('18:00'), 18], [at('18:00'), at('19:00'), 30]],
    );
    for (const s of out) assert.ok(slots.some((o) => o.resourceId === s.resourceId && o.startAt === s.startAt && o.endAt === s.endAt), 'slot nie został pocięty');
  });
});
