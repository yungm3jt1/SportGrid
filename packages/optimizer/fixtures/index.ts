/**
 * Fixture demonstracyjne. Każdy zawiera opis, a oczekiwane liczby w testach są WYLICZANE przez
 * algorytm i porównywane z wyczerpującą wyrocznią — nie wpisane na sztywno w UI/raport.
 */
import { at, grid, RESOURCES as R, req } from './common.ts';
import type { OptimizerInput } from '../src/types.ts';

export interface Fixture {
  name: string;
  description: string;
  input: OptimizerInput;
}

const window = { from: at('16:00'), to: at('22:00') };

/** F1: elastyczna grupa może grać w hall-01 lub hall-02, druga (20 os.) mieści się tylko w hall-01. */
export const flexibleVsFixed: Fixture = {
  name: 'flexible-vs-fixed',
  description:
    'Grupa A (10 os., siatkówka) zgłasza się pierwsza i pasuje do obu sal. Grupa B (20 os., koszykówka) mieści się tylko w hall-01. ' +
    'FIFO daje A salę hall-01 i B zostaje bez miejsca; alokacja przenosi A do hall-02.',
  input: {
    ...window,
    resources: [R['hall-01-main']!, R['hall-02-main']!],
    slots: [
      { resourceId: 'hall-01-main', startAt: at('17:00'), endAt: at('18:00'), remainingCapacity: 1 },
      { resourceId: 'hall-02-main', startAt: at('17:00'), endAt: at('18:00'), remainingCapacity: 1 },
    ],
    requests: [
      req({ id: 'f1-group-a', requestedSport: 'volleyball', earliestStart: at('17:00'), latestEnd: at('18:00'), durationMinutes: 60, partySize: 10 }),
      req({ id: 'f1-group-b', requestedSport: 'basketball', earliestStart: at('17:00'), latestEnd: at('18:00'), durationMinutes: 60, partySize: 20 }),
    ],
  },
};

/** F2: jedno boisko, siatka 60 min + bufor 15 → sloty 17:00, 18:15, 19:30; grupa elastyczna i dwie sztywne. */
export const timeShift: Fixture = {
  name: 'time-shift',
  description:
    'pitch-01: sloty 17:00, 18:15 i 19:30 (60 min, bufor 15). Grupa elastyczna (17:00–21:00) zgłasza się pierwsza; ' +
    'sztywne grupy chcą 17:00–18:00 i 19:30–20:30. FIFO daje elastycznej 17:00; alokacja przesuwa ją na 18:15.',
  input: {
    ...window,
    resources: [R['pitch-01-field']!],
    slots: grid(R['pitch-01-field']!, '17:00', '21:00'),
    requests: [
      req({ id: 'f2-flex', requestedSport: 'football', earliestStart: at('17:00'), latestEnd: at('21:00'), durationMinutes: 60, partySize: 12 }),
      req({ id: 'f2-early', requestedSport: 'football', earliestStart: at('17:00'), latestEnd: at('18:00'), durationMinutes: 60, partySize: 14 }),
      req({ id: 'f2-late', requestedSport: 'football', earliestStart: at('19:30'), latestEnd: at('20:30'), durationMinutes: 60, partySize: 16 }),
    ],
  },
};

/** F3: basen w trybie CAPACITY (30 miejsc), wymagany ratownik. */
export const poolCapacity: Fixture = {
  name: 'pool-capacity',
  description:
    'pool-01: 30 miejsc 17–19, ratownik 16:30–19:30. Grupa 20 os. (elastyczna 17–19) zgłasza się pierwsza, potem dwie grupy po 15 os. tylko 17–18. ' +
    'FIFO wpuszcza 20 os. o 17:00 i brakuje miejsc; alokacja przesuwa dużą grupę na 18:00.',
  input: {
    ...window,
    resources: [R['pool-01-open']!],
    slots: [
      { resourceId: 'pool-01-open', startAt: at('17:00'), endAt: at('18:00'), remainingCapacity: 30 },
      { resourceId: 'pool-01-open', startAt: at('18:00'), endAt: at('19:00'), remainingCapacity: 30 },
    ],
    staffWindows: [{ facilityId: 'pool-01', startAt: at('16:30'), endAt: at('19:30') }],
    requests: [
      req({ id: 'f3-big', requestedSport: 'swimming', earliestStart: at('17:00'), latestEnd: at('19:00'), durationMinutes: 60, partySize: 20 }),
      req({ id: 'f3-club-a', requestedSport: 'swimming', earliestStart: at('17:00'), latestEnd: at('18:00'), durationMinutes: 60, partySize: 15 }),
      req({ id: 'f3-club-b', requestedSport: 'swimming', earliestStart: at('17:00'), latestEnd: at('18:00'), durationMinutes: 60, partySize: 15 }),
    ],
  },
};

/**
 * Scenariusz C (kontrakt §7): pięć obiektów, konkurencja o pitch-01, preferencje, fikcyjne odległości
 * i każdy typ niezaspokojonego żądania, aby UI mogło pokazać wyjaśnienia.
 */
export const scenarioC: Fixture = {
  name: 'scenario-c',
  description:
    'Pięć obiektów demo. Trzy drużyny chcą pitch-01 o 17:00; algorytm proponuje pitch-02 lub inną godzinę i wyjaśnia dlaczego. ' +
    'hall-02 w serwisie (brak slotów), basen bez ratownika po 19:00, sesje basenu 60 min (żądanie 90 min nie pasuje).',
  input: {
    ...window,
    resources: Object.values(R),
    slots: [
      ...grid(R['pitch-01-field']!, '17:00', '19:15'), // 17:00, 18:15
      ...grid(R['pitch-02-field']!, '17:00', '18:00'), // 17:00
      ...grid(R['pitch-02-field']!, '19:00', '21:00'), // 19:00
      ...grid(R['hall-01-main']!, '18:00', '21:00'), // 18:00, 19:10
      // hall-02 — MAINTENANCE: backend nie zwraca slotów.
      ...grid(R['pool-01-open']!, '17:00', '19:00', 24),
      ...grid(R['pool-01-open']!, '19:00', '21:00', 30),
    ],
    staffWindows: [{ facilityId: 'pool-01', startAt: at('16:30'), endAt: at('19:00') }],
    distances: [
      { requestId: 'c-fc-orly', facilityId: 'pitch-01', km: 0.8 },
      { requestId: 'c-fc-orly', facilityId: 'pitch-02', km: 2.4 },
      { requestId: 'c-oldboys', facilityId: 'pitch-01', km: 1.1 },
      { requestId: 'c-oldboys', facilityId: 'pitch-02', km: 1.9 },
      { requestId: 'c-juniors', facilityId: 'pitch-01', km: 0.5 },
      { requestId: 'c-juniors', facilityId: 'pitch-02', km: 3.0 },
    ],
    requests: [
      req({ id: 'c-fc-orly', requestedSport: 'football', earliestStart: at('17:00'), latestEnd: at('19:00'), durationMinutes: 60, partySize: 14, preferredFacilityIds: ['pitch-01'], flexibilityMinutes: 60 }),
      req({ id: 'c-oldboys', requestedSport: 'football', earliestStart: at('17:00'), latestEnd: at('18:00'), durationMinutes: 60, partySize: 12, preferredFacilityIds: ['pitch-01'] }),
      req({ id: 'c-juniors', requestedSport: 'football', earliestStart: at('17:00'), latestEnd: at('18:30'), durationMinutes: 60, partySize: 18, preferredFacilityIds: ['pitch-01'], maxPriceGrosze: 12000 }),
      req({ id: 'c-volley', requestedSport: 'volleyball', earliestStart: at('18:00'), latestEnd: at('19:30'), durationMinutes: 60, partySize: 12, preferredFacilityIds: ['hall-02'], flexibilityMinutes: 30 }),
      req({ id: 'c-swim-seniors', requestedSport: 'swimming', earliestStart: at('17:30'), latestEnd: at('18:30'), durationMinutes: 60, partySize: 10, flexibilityMinutes: 30 }),
      req({ id: 'c-swim-evening', requestedSport: 'swimming', earliestStart: at('19:00'), latestEnd: at('21:00'), durationMinutes: 60, partySize: 8 }),
      req({ id: 'c-swim-long', requestedSport: 'swimming', earliestStart: at('17:00'), latestEnd: at('19:00'), durationMinutes: 90, partySize: 4 }),
      req({ id: 'c-handball-big', requestedSport: 'handball', earliestStart: at('18:00'), latestEnd: at('20:00'), durationMinutes: 60, partySize: 40 }),
      req({ id: 'c-tennis', requestedSport: 'tennis', earliestStart: at('17:00'), latestEnd: at('19:00'), durationMinutes: 60, partySize: 4 }),
      req({ id: 'c-budget', requestedSport: 'basketball', earliestStart: at('18:00'), latestEnd: at('20:00'), durationMinutes: 60, partySize: 10, maxPriceGrosze: 5000 }),
      req({ id: 'c-morning', requestedSport: 'football', earliestStart: at('08:00', '2026-12-15'), latestEnd: at('09:00', '2026-12-15'), durationMinutes: 60, partySize: 10 }),
    ],
  },
};

export const FIXTURES: Fixture[] = [flexibleVsFixed, timeShift, poolCapacity, scenarioC];
