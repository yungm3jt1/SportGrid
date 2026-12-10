/**
 * Ogólność: algorytm działa na dowolnych zasobach i ograniczeniach z konfiguracji — bez logiki zależnej
 * od typu obiektu. Każdy przypadek sprawdzany niezależnym walidatorem i (gdzie mała skala) wyczerpującą wyrocznią.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { recommend } from '../src/index.ts';
import type { DemandRequest, OptimizerInput, OptimizerResource } from '../src/types.ts';
import { at, grid } from '../fixtures/common.ts';
import { assertValid, oracle } from './helpers.ts';

const base = { from: at('08:00'), to: at('22:00') };
let n = 0;
const r = (p: Partial<DemandRequest> & Pick<DemandRequest, 'id' | 'requestedSport'>): DemandRequest => ({
  earliestStart: at('17:00'),
  latestEnd: at('18:00'),
  durationMinutes: 60,
  partySize: 4,
  preferredFacilityIds: [],
  flexibilityMinutes: 0,
  createdAt: new Date(Date.UTC(2026, 11, 1, 12, 0, 0, ++n)).toISOString(),
  ...p,
});
const res = (p: Partial<OptimizerResource> & Pick<OptimizerResource, 'id' | 'facilityId' | 'sports'>): OptimizerResource => ({
  mode: 'EXCLUSIVE',
  capacity: 20,
  priceGrossGrosze: 5000,
  durationMinutes: 60,
  bufferMinutes: 0,
  requiresStaff: false,
  ...p,
});
const check = (input: OptimizerInput) => {
  const out = recommend(input);
  assertValid(input, out);
  const best = oracle(input);
  assert.deepEqual({ count: out.metrics.assignedRequests, score: out.metrics.totalScore }, best, 'wyrocznia');
  return out;
};
const reason = (out: ReturnType<typeof recommend>, id: string) => out.unassigned.find((u) => u.requestId === id)?.reason;
const assigned = (out: ReturnType<typeof recommend>, id: string) => out.assignments.find((a) => a.requestId === id);

describe('ogólność zasobów i ograniczeń', () => {
  it('zasób EXCLUSIVE: jedna grupa na slot, druga dostaje CONFLICT', () => {
    const court = res({ id: 'court-1', facilityId: 'f-1', sports: ['VOLLEYBALL'] });
    const out = check({ ...base, resources: [court], slots: grid(court, '17:00', '18:00'), requests: [r({ id: 'a', requestedSport: 'volleyball' }), r({ id: 'b', requestedSport: 'VOLLEYBALL' })] });
    assert.equal(out.assignments.length, 1);
    assert.equal(out.unassigned[0]!.reason, 'CONFLICT');
  });

  it('zasób CAPACITY: wiele grup w jednym slocie do limitu miejsc', () => {
    const gym = res({ id: 'gym-open', facilityId: 'f-2', mode: 'CAPACITY', capacity: 15, sports: ['FITNESS'] });
    const out = check({ ...base, resources: [gym], slots: grid(gym, '17:00', '18:00'), requests: [6, 5, 4, 3].map((p, i) => r({ id: `g${i}`, requestedSport: 'FITNESS', partySize: p })) });
    assert.equal(out.assignments.reduce((s, a) => s + a.partySize, 0), 15);
    assert.equal(out.assignments.length, 3);
  });

  it('niezależnie rezerwowalne tory pływackie: tory nie blokują się nawzajem, grupy nie są dzielone między tory', () => {
    const lanes = [1, 2, 3, 4].map((i) => res({ id: `pool-x-lane-${i}`, facilityId: 'pool-x', mode: 'CAPACITY', capacity: 6, sports: ['SWIMMING'], durationMinutes: 45, bufferMinutes: 15, requiresStaff: true }));
    const input: OptimizerInput = {
      ...base,
      resources: lanes,
      slots: lanes.flatMap((l) => grid(l, '17:00', '18:00')),
      staffWindows: [{ facilityId: 'pool-x', startAt: at('16:00'), endAt: at('21:00') }],
      requests: [
        r({ id: 'club-a', requestedSport: 'SWIMMING', durationMinutes: 45, partySize: 6, preferredFacilityIds: ['pool-x'] }),
        r({ id: 'club-b', requestedSport: 'SWIMMING', durationMinutes: 45, partySize: 6 }),
        r({ id: 'pair', requestedSport: 'SWIMMING', durationMinutes: 45, partySize: 2 }),
        r({ id: 'trio', requestedSport: 'SWIMMING', durationMinutes: 45, partySize: 3 }),
        r({ id: 'family', requestedSport: 'SWIMMING', durationMinutes: 45, partySize: 4 }),
        r({ id: 'big', requestedSport: 'SWIMMING', durationMinutes: 45, partySize: 8 }), // > 6 na tor, bez dzielenia
      ],
    };
    const out = check(input);
    assert.equal(reason(out, 'big'), 'CAPACITY');
    assert.equal(out.assignments.length, 5, '6 + 6 + (2+3 lub 2+4) + reszta na 4 torach');
    const lanesUsed = new Set(out.assignments.map((a) => a.resourceId));
    assert.ok(lanesUsed.size >= 3);
  });

  it('wiele zasobów w jednym obiekcie: równoległe rezerwacje, wspólny nadzór na poziomie obiektu', () => {
    const main = res({ id: 'hall-z-main', facilityId: 'hall-z', capacity: 24, sports: ['BASKETBALL', 'VOLLEYBALL'], requiresStaff: true });
    const small = res({ id: 'hall-z-small', facilityId: 'hall-z', capacity: 10, sports: ['VOLLEYBALL', 'YOGA'], requiresStaff: true });
    const input: OptimizerInput = {
      ...base,
      resources: [main, small],
      slots: [...grid(main, '17:00', '19:00'), ...grid(small, '17:00', '19:00')],
      staffWindows: [{ facilityId: 'hall-z', startAt: at('17:00'), endAt: at('18:00') }],
      requests: [
        r({ id: 'bb', requestedSport: 'BASKETBALL', partySize: 12 }),
        r({ id: 'yoga', requestedSport: 'YOGA', partySize: 8 }),
        r({ id: 'vb-late', requestedSport: 'VOLLEYBALL', partySize: 8, earliestStart: at('18:00'), latestEnd: at('19:00') }),
      ],
    };
    const out = check(input);
    assert.equal(assigned(out, 'bb')!.resourceId, 'hall-z-main');
    assert.equal(assigned(out, 'yoga')!.resourceId, 'hall-z-small');
    assert.equal(assigned(out, 'bb')!.startAt, assigned(out, 'yoga')!.startAt, 'ten sam czas, różne zasoby obiektu');
    assert.equal(reason(out, 'vb-late'), 'NO_FEASIBLE_ASSIGNMENT', 'brak nadzoru po 18:00');
  });

  it('różne długości slotów w jednym wejściu (45 / 60 / 90 min)', () => {
    const s45 = res({ id: 'r45', facilityId: 'f-45', sports: ['PADEL'], durationMinutes: 45, bufferMinutes: 15 });
    const s60 = res({ id: 'r60', facilityId: 'f-60', sports: ['PADEL'], durationMinutes: 60 });
    const s90 = res({ id: 'r90', facilityId: 'f-90', sports: ['PADEL'], durationMinutes: 90, bufferMinutes: 10 });
    const input: OptimizerInput = {
      ...base,
      resources: [s45, s60, s90],
      slots: [...grid(s45, '17:00', '18:00'), ...grid(s60, '17:00', '18:00'), ...grid(s90, '17:00', '18:30')],
      requests: [
        r({ id: 'd90', requestedSport: 'PADEL', durationMinutes: 90, latestEnd: at('18:30') }),
        r({ id: 'd60', requestedSport: 'PADEL', durationMinutes: 60, latestEnd: at('18:30') }),
        r({ id: 'd45', requestedSport: 'PADEL', durationMinutes: 45, latestEnd: at('18:30') }),
        r({ id: 'd120', requestedSport: 'PADEL', durationMinutes: 120, latestEnd: at('20:00') }),
      ],
    };
    const out = check(input);
    assert.equal(assigned(out, 'd90')!.resourceId, 'r90');
    assert.equal(assigned(out, 'd60')!.resourceId, 'r60', 'slot dłuższy możliwy, ale dokładny ma pierwszeństwo');
    assert.equal(assigned(out, 'd45')!.resourceId, 'r45');
    assert.equal(reason(out, 'd120'), 'NO_COMPATIBLE_RESOURCE');
  });

  it('wymagany nadzór na poziomie pojedynczego zasobu (tor) i obiektu', () => {
    const l1 = res({ id: 'lane-1', facilityId: 'pool-y', mode: 'CAPACITY', capacity: 6, sports: ['SWIMMING'], requiresStaff: true });
    const l2 = res({ id: 'lane-2', facilityId: 'pool-y', mode: 'CAPACITY', capacity: 6, sports: ['SWIMMING'], requiresStaff: true });
    const input: OptimizerInput = {
      ...base,
      resources: [l1, l2],
      slots: [...grid(l1, '17:00', '19:00'), ...grid(l2, '17:00', '19:00')],
      // instruktor tylko na torze 1 (17–19); ratownik obiektu brak → tor 2 bez nadzoru
      staffWindows: [{ facilityId: 'pool-y', resourceId: 'lane-1', startAt: at('17:00'), endAt: at('19:00') }],
      requests: [
        r({ id: 's1', requestedSport: 'SWIMMING', partySize: 6 }),
        r({ id: 's2', requestedSport: 'SWIMMING', partySize: 6 }),
        r({ id: 's3', requestedSport: 'SWIMMING', partySize: 6, earliestStart: at('17:00'), latestEnd: at('19:00') }),
      ],
    };
    const out = check(input);
    assert.ok(out.assignments.every((a) => a.resourceId === 'lane-1'), 'tor bez nadzoru nie jest używany');
    assert.equal(out.assignments.length, 2, 'tor 1: 17:00 i 18:00');
    const unsupervised = check({ ...input, resources: [l2], slots: grid(l2, '17:00', '19:00'), requests: [r({ id: 'x', requestedSport: 'SWIMMING' })] });
    assert.equal(reason(unsupervised, 'x'), 'NO_FEASIBLE_ASSIGNMENT');
  });

  it('nowy typ obiektu bez zmian w kodzie (ścianka wspinaczkowa, kort) i limit maxPartySize', () => {
    const wall = res({ id: 'wall-1', facilityId: 'climb-1', facilityKind: 'CLIMBING_WALL', mode: 'CAPACITY', capacity: 12, maxPartySize: 6, sports: ['bouldering'], requiresStaff: true, durationMinutes: 120 });
    const court = res({ id: 'court-t', facilityId: 'tennis-1', facilityKind: 'TENNIS_COURT', capacity: 4, sports: ['tennis'] });
    const input: OptimizerInput = {
      ...base,
      resources: [wall, court],
      slots: [...grid(wall, '16:00', '20:00'), ...grid(court, '17:00', '19:00')],
      staffWindows: [{ facilityId: 'climb-1', startAt: at('16:00'), endAt: at('20:00') }],
      requests: [
        r({ id: 'climbers', requestedSport: 'BOULDERING', partySize: 5, durationMinutes: 120, earliestStart: at('16:00'), latestEnd: at('18:00') }),
        r({ id: 'school-trip', requestedSport: 'BOULDERING', partySize: 8, durationMinutes: 120, earliestStart: at('16:00'), latestEnd: at('20:00') }),
        r({ id: 'doubles', requestedSport: 'Tennis', partySize: 4 }),
      ],
    };
    const out = check(input);
    assert.equal(assigned(out, 'climbers')!.resourceId, 'wall-1');
    assert.equal(reason(out, 'school-trip'), 'CAPACITY', 'maxPartySize 6 < 8 mimo capacity 12');
    assert.equal(assigned(out, 'doubles')!.resourceId, 'court-t');
  });

  it('zasób bez zdefiniowanych sportów nie jest zgodny z niczym (brak zgadywania po typie)', () => {
    const unknown = { ...res({ id: 'pitch-q', facilityId: 'pitch-q', facilityKind: 'PITCH', sports: [] }), sports: undefined };
    const out = recommend({ ...base, resources: [unknown], slots: grid(unknown, '17:00', '18:00'), requests: [r({ id: 'f', requestedSport: 'football' })] });
    assert.equal(reason(out, 'f'), 'NO_COMPATIBLE_RESOURCE');
  });
});
