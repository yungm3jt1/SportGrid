/** EXACT_SLOTS (domyślny tryb): każdy kandydat to cały slot z backendu — dokładnie to, co przyjmie POST /bookings/hold. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { recommend, recommendFifo } from '../src/index.ts';
import type { DemandRequest, OptimizerInput } from '../src/types.ts';
import { at, grid, RESOURCES as R } from '../fixtures/common.ts';
import { assertValid, oracle, rng } from './helpers.ts';

const base = { from: at('16:00'), to: at('22:00') };
const allDayStaff = [{ facilityId: 'pool-01', startAt: at('16:00'), endAt: at('22:00') }];
let n = 0;
const r = (p: Partial<DemandRequest> & Pick<DemandRequest, 'id'>): DemandRequest => ({
  requestedSport: 'football',
  earliestStart: at('17:00'),
  latestEnd: at('18:00'),
  durationMinutes: 60,
  partySize: 10,
  preferredFacilityIds: [],
  flexibilityMinutes: 0,
  createdAt: new Date(Date.UTC(2026, 11, 1, 12, 0, 0, ++n)).toISOString(),
  ...p,
});

describe('EXACT_SLOTS — rezerwowalność', () => {
  it('jest trybem domyślnym; przydział = dokładnie slot z wejścia, nigdy fragment', () => {
    const pitch = R['pitch-01-field']!;
    const input: OptimizerInput = { ...base, resources: [pitch], slots: grid(pitch, '17:00', '21:00'), requests: [r({ id: 'a', earliestStart: at('17:30'), latestEnd: at('20:00') })] };
    const res = recommend(input);
    assertValid(input, res);
    assert.equal(res.metrics.slotMode, 'EXACT_SLOTS');
    // 17:30 nie jest początkiem slotu (17:00, 18:15, 19:30) → pierwszy slot w oknie to 18:15
    assert.equal(res.assignments[0]!.startAt, at('18:15'));
  });

  it('slot krótszy niż żądanie → NO_COMPATIBLE_RESOURCE z wyjaśnieniem długości', () => {
    const pool = { ...R['pool-01-open']!, durationMinutes: 45, bufferMinutes: 15 };
    const input: OptimizerInput = {
      ...base,
      resources: [pool],
      slots: grid(pool, '17:00', '21:00'),
      staffWindows: allDayStaff,
      requests: [
        r({ id: 'swim60', requestedSport: 'swimming', durationMinutes: 60, partySize: 3, latestEnd: at('21:00') }),
        r({ id: 'swim45', requestedSport: 'swimming', durationMinutes: 45, partySize: 3, latestEnd: at('21:00') }),
      ],
    };
    const res = recommend(input);
    assertValid(input, res);
    assert.deepEqual(res.unassigned.map((u) => [u.requestId, u.reason]), [['swim60', 'NO_COMPATIBLE_RESOURCE']]);
    assert.match(res.unassigned[0]!.message!, /45 min.*60 min/);
    assert.equal(res.assignments[0]!.requestId, 'swim45');
  });

  it('slot dłuższy niż żądanie: dozwolony, osobo-minuty z żądanego czasu, kara za nadmiar', () => {
    const hall90 = { ...R['hall-01-main']!, durationMinutes: 90, bufferMinutes: 15 };
    const hall60 = { ...R['hall-02-main']!, capacity: 24, priceGrossGrosze: 15000 };
    const input: OptimizerInput = {
      ...base,
      resources: [hall90, hall60],
      slots: [...grid(hall90, '17:00', '18:30'), ...grid(hall60, '17:00', '18:00')],
      requests: [r({ id: 'v', requestedSport: 'volleyball', partySize: 12 })],
    };
    const res = recommend(input);
    assertValid(input, res);
    assert.equal(res.assignments[0]!.resourceId, 'hall-02-main', 'przy równej cenie preferuj slot o długości żądania');

    const only90: OptimizerInput = { ...input, resources: [hall90], slots: grid(hall90, '17:00', '18:30') };
    const res90 = recommend(only90);
    assertValid(only90, res90);
    assert.equal(res90.assignments[0]!.endAt, at('18:30'));
    assert.equal(res90.assignments[0]!.servedMinutes, 60);
    assert.equal(res90.metrics.assignedPersonMinutes, 12 * 60, 'osobo-minuty z żądania, nie 12 × 90');
    assert.match(res90.assignments[0]!.reason, /90 min \(żądano 60 min\)/);
  });

  it('okno dotyczy czasu gry: 60 min w slocie 90 min musi zmieścić się do latestEnd (+ elastyczność)', () => {
    const hall90 = { ...R['hall-01-main']!, durationMinutes: 90, bufferMinutes: 15 };
    const input: OptimizerInput = { ...base, resources: [hall90], slots: grid(hall90, '17:00', '18:30'), requests: [r({ id: 'v', requestedSport: 'volleyball' })] };
    assert.equal(recommend(input).assignments.length, 1);
    const late: OptimizerInput = { ...input, requests: [r({ id: 'v2', requestedSport: 'volleyball', earliestStart: at('17:15'), latestEnd: at('18:15') })] };
    assert.equal(recommend(late).unassigned[0]!.reason, 'OUTSIDE_WINDOW');
  });

  it('cena = pełna cena slotu (formuła backendu priceFor), budżet sprawdzany względem niej', () => {
    const hall90 = { ...R['hall-01-main']!, durationMinutes: 90, priceGrossGrosze: 15000 };
    const mkIn = (max: number): OptimizerInput => ({ ...base, resources: [hall90], slots: grid(hall90, '17:00', '18:30'), requests: [r({ id: 'v', requestedSport: 'volleyball', maxPriceGrosze: max })] });
    assert.equal(recommend(mkIn(14999)).unassigned[0]!.reason, 'BUDGET');
    assert.equal(recommend(mkIn(15000)).assignments[0]!.priceGrosze, 15000);
    const pool = R['pool-01-open']!;
    const swim = recommend({ ...base, resources: [pool], slots: grid(pool, '17:00', '18:00'), staffWindows: allDayStaff, requests: [r({ id: 's', requestedSport: 'swimming', partySize: 4 })] });
    assert.equal(swim.assignments[0]!.priceGrosze, pool.priceGrossGrosze * 4);
  });

  it('allowedResourceIds (obiekt tylko dla grup) jest respektowany', () => {
    const input: OptimizerInput = {
      ...base,
      resources: [R['hall-01-main']!, R['hall-02-main']!],
      slots: [...grid(R['hall-01-main']!, '17:00', '18:00'), ...grid(R['hall-02-main']!, '17:00', '18:00')],
      requests: [
        r({ id: 'solo', requestedSport: 'volleyball', partySize: 8, preferredFacilityIds: ['hall-01'], allowedResourceIds: ['hall-02-main'] }),
        r({ id: 'nowhere', requestedSport: 'volleyball', partySize: 8, allowedResourceIds: [] }),
      ],
    };
    const res = recommend(input);
    assertValid(input, res);
    assert.equal(res.assignments[0]!.resourceId, 'hall-02-main');
    assert.equal(res.unassigned[0]!.reason, 'NO_COMPATIBLE_RESOURCE');
  });
});

describe('EXACT_SLOTS — zgodność wielu przydziałów po rezerwacji', () => {
  it('sloty z różnych okien bliżej niż bufor: najwyżej jeden przydział (jak evaluateSlot w hold)', () => {
    const pitch = R['pitch-01-field']!; // bufor 15
    const input: OptimizerInput = {
      ...base,
      resources: [pitch],
      slots: [...grid(pitch, '17:00', '18:00'), ...grid(pitch, '18:05', '19:05')],
      requests: [r({ id: 'a', latestEnd: at('19:05') }), r({ id: 'b', latestEnd: at('19:05') })],
    };
    const res = recommend(input);
    assertValid(input, res);
    assert.equal(res.assignments.length, 1);
    assert.equal(res.unassigned[0]!.reason, 'CONFLICT');
  });

  it('CAPACITY: suma grup w jednym slocie ≤ remainingCapacity', () => {
    const pool = R['pool-01-open']!;
    const input: OptimizerInput = {
      ...base,
      resources: [pool],
      slots: grid(pool, '17:00', '18:00', 10),
      staffWindows: allDayStaff,
      requests: [4, 5, 3].map((p, i) => r({ id: `s${i}`, requestedSport: 'swimming', partySize: p })),
    };
    const res = recommend(input);
    assertValid(input, res);
    assert.ok(res.assignments.reduce((s, a) => s + a.partySize, 0) <= 10);
    assert.equal(res.assignments.length, 2);
  });

  it('sekwencyjny „hold” wszystkich rekomendacji (model reguł backendu, niezależny od solvera) + wyrocznia, 40 instancji', () => {
    const pitch = R['pitch-01-field']!;
    const hall = R['hall-01-main']!;
    const pool = R['pool-01-open']!;
    const byId = new Map([pitch, hall, pool].map((x) => [x.id, x]));
    const sports = ['football', 'volleyball', 'swimming'];
    for (let seed = 1; seed <= 40; seed++) {
      const rand = rng(seed);
      const slots = [...grid(pitch, '16:00', '22:00'), ...grid(hall, '16:00', '22:00'), ...grid(pool, '16:00', '22:00', 8 + Math.floor(rand() * 20))].filter(() => rand() > 0.25);
      const requests = Array.from({ length: 4 + Math.floor(rand() * 8) }, (_, i) => {
        const h = 16 + Math.floor(rand() * 5);
        return r({
          id: `q${i}`,
          requestedSport: sports[Math.floor(rand() * 3)]!,
          earliestStart: at(`${h}:00`),
          latestEnd: at(`${Math.min(22, h + 1 + Math.floor(rand() * 3))}:00`),
          partySize: 2 + Math.floor(rand() * 12),
          flexibilityMinutes: [0, 30, 60][Math.floor(rand() * 3)]!,
        });
      });
      const input: OptimizerInput = { ...base, resources: [pitch, hall, pool], slots, requests, staffWindows: allDayStaff };
      const opt = recommend(input);
      for (const result of [opt, recommendFifo(input)]) {
        // Reguły jak w server/domain/slots.ts evaluateSlot, aplikowane po kolei jak kolejne hold.
        const booked: { resourceId: string; s: number; e: number; party: number }[] = [];
        for (const a of result.assignments) {
          const res = byId.get(a.resourceId)!;
          const s = Date.parse(a.startAt);
          const e = Date.parse(a.endAt);
          const b = res.bufferMinutes * 60_000;
          const slot = slots.find((x) => x.resourceId === a.resourceId && Date.parse(x.startAt) === s && Date.parse(x.endAt) === e);
          assert.ok(slot, `seed ${seed}: ${a.requestId} nie jest slotem`);
          const mine = booked.filter((x) => x.resourceId === a.resourceId);
          if (res.mode === 'EXCLUSIVE') {
            assert.ok(!mine.some((x) => x.s < e + b && s - b < x.e), `seed ${seed}: ${a.requestId} SLOT_TAKEN po wcześniejszych hold`);
            assert.ok(a.partySize <= res.capacity);
          } else {
            const used = mine.filter((x) => x.s < e && s < x.e).reduce((t, x) => t + x.party, 0);
            assert.ok(used + a.partySize <= slot.remainingCapacity, `seed ${seed}: ${a.requestId} CAPACITY_EXCEEDED`);
          }
          booked.push({ resourceId: a.resourceId, s, e, party: a.partySize });
        }
      }
      assertValid(input, opt);
      assert.deepEqual({ count: opt.metrics.assignedRequests, score: opt.metrics.totalScore }, oracle(input), `seed ${seed}: wyrocznia`);
      assert.ok(opt.metrics.assignedRequests >= opt.metrics.baselineAssignedRequests!);
      assert.equal(opt.metrics.truncatedRequests, 0);
    }
  });
});
