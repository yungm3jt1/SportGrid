/**
 * SCENARIUSZ ILUSTRACYJNY — SKONSTRUOWANY CELOWO, aby pokazać MECHANIZM, przez który przydział globalny
 * może obsłużyć więcej grup niż FIFO. To NIE jest pomiar, prognoza ani wynik benchmarku.
 * Nie jest częścią zbioru seeda ani benchmarku (packages/optimizer/scripts/benchmark.ts).
 *
 * Konfiguracja zasobów = jak w zamrożonym zbiorze seeda (lib/contracts/fixtures/optimizer-input.json):
 * hall-01-main 90 min + bufor 15 (obiekt „tylko grupy”), hall-02-main 60 min, pool-01-session 45 min / 24 miejsca
 * (ratownik), pitch-01-full 60 min. Jeden wieczór, wtorek 15.12.2026, dane fikcyjne.
 */
import type { DemandRequest, OptimizerInput, OptimizerResource } from '../src/types.ts';

export const ILLUSTRATIVE_LABEL =
  'SCENARIUSZ ILUSTRACYJNY (skonstruowany, dane fikcyjne) — pokazuje mechanizm, nie jest pomiarem ani prognozą';

const DATE = '2026-12-15';
const t = (hhmm: string) => new Date(`${DATE}T${hhmm}:00+01:00`).toISOString();

export const ILLUSTRATIVE_RESOURCES: OptimizerResource[] = [
  { id: 'hall-01-main', facilityId: 'hall-01', facilityKind: 'HALL', mode: 'EXCLUSIVE', capacity: 30, priceGrossGrosze: 15000, durationMinutes: 90, sports: ['FUTSAL', 'BASKETBALL', 'VOLLEYBALL', 'BADMINTON'], bufferMinutes: 15, requiresStaff: false },
  { id: 'hall-02-main', facilityId: 'hall-02', facilityKind: 'HALL', mode: 'EXCLUSIVE', capacity: 24, priceGrossGrosze: 10000, durationMinutes: 60, sports: ['VOLLEYBALL', 'BASKETBALL', 'BADMINTON', 'FUTSAL'], bufferMinutes: 0, requiresStaff: false },
  { id: 'pitch-01-full', facilityId: 'pitch-01', facilityKind: 'PITCH', mode: 'EXCLUSIVE', capacity: 22, priceGrossGrosze: 0, durationMinutes: 60, sports: ['FOOTBALL'], bufferMinutes: 0, requiresStaff: false },
  { id: 'pool-01-session', facilityId: 'pool-01', facilityKind: 'POOL', mode: 'CAPACITY', capacity: 24, priceGrossGrosze: 1200, durationMinutes: 45, sports: ['SWIMMING'], bufferMinutes: 15, requiresStaff: true },
];

const slot = (resourceId: string, start: string, end: string, remainingCapacity: number) => ({ resourceId, startAt: t(start), endAt: t(end), remainingCapacity });

let seq = 0;
const req = (p: Omit<DemandRequest, 'createdAt' | 'flexibilityMinutes' | 'preferredFacilityIds'> & Partial<DemandRequest> & { label: string }): DemandRequest & { label: string } => ({
  preferredFacilityIds: [],
  flexibilityMinutes: 0,
  createdAt: new Date(Date.UTC(2026, 11, 14, 8, ++seq, 0)).toISOString(), // kolejność zgłoszeń = kolejność FIFO
  ...p,
});

const openToAll = ['hall-02-main', 'pitch-01-full', 'pool-01-session']; // osoba bez grupy — bez hall-01 („tylko grupy”)

export const ILLUSTRATIVE_REQUESTS = [
  req({ id: 'il-01', label: 'Siatkówka (grupa), elastyczna 17–20', requestedSport: 'VOLLEYBALL', earliestStart: t('17:00'), latestEnd: t('20:00'), durationMinutes: 60, partySize: 10 }),
  req({ id: 'il-02', label: 'Liga futsalu (grupa), tylko 17:00–18:30', requestedSport: 'FUTSAL', earliestStart: t('17:00'), latestEnd: t('18:30'), durationMinutes: 90, partySize: 14 }),
  req({ id: 'il-03', label: 'Koszykówka (osoby bez grupy), tylko 17–18', requestedSport: 'BASKETBALL', earliestStart: t('17:00'), latestEnd: t('18:00'), durationMinutes: 60, partySize: 10, allowedResourceIds: openToAll }),
  req({ id: 'il-04', label: 'Klub pływacki 16 os., elastyczny 17–20', requestedSport: 'SWIMMING', earliestStart: t('17:00'), latestEnd: t('20:00'), durationMinutes: 45, partySize: 16 }),
  req({ id: 'il-05', label: 'Szkółka pływacka 12 os., tylko 17:00', requestedSport: 'SWIMMING', earliestStart: t('17:00'), latestEnd: t('17:45'), durationMinutes: 45, partySize: 12, allowedResourceIds: openToAll }),
  req({ id: 'il-06', label: 'Seniorzy 10 os., tylko 17:00', requestedSport: 'SWIMMING', earliestStart: t('17:00'), latestEnd: t('17:45'), durationMinutes: 45, partySize: 10, allowedResourceIds: openToAll }),
  req({ id: 'il-07', label: 'Piłka nożna, elastyczna 17–21', requestedSport: 'FOOTBALL', earliestStart: t('17:00'), latestEnd: t('21:00'), durationMinutes: 60, partySize: 14, allowedResourceIds: openToAll }),
  req({ id: 'il-08', label: 'Trening juniorów, tylko 17–18', requestedSport: 'FOOTBALL', earliestStart: t('17:00'), latestEnd: t('18:00'), durationMinutes: 60, partySize: 16, allowedResourceIds: openToAll }),
  req({ id: 'il-09', label: 'Turniej 30 os. (za duża grupa)', requestedSport: 'FOOTBALL', earliestStart: t('17:00'), latestEnd: t('21:00'), durationMinutes: 60, partySize: 30, allowedResourceIds: openToAll }),
];

export const ILLUSTRATIVE_INPUT: OptimizerInput = {
  from: t('16:00'),
  to: t('22:00'),
  resources: ILLUSTRATIVE_RESOURCES,
  // Siatka jak w backendzie: start okna + n × (czas + bufor)
  slots: [
    slot('hall-01-main', '17:00', '18:30', 30),
    slot('hall-01-main', '18:45', '20:15', 30),
    slot('hall-02-main', '17:00', '18:00', 24),
    slot('hall-02-main', '18:00', '19:00', 24),
    slot('hall-02-main', '19:00', '20:00', 24),
    slot('pool-01-session', '17:00', '17:45', 24),
    slot('pool-01-session', '18:00', '18:45', 24),
    slot('pool-01-session', '19:00', '19:45', 24),
    slot('pitch-01-full', '17:00', '18:00', 22),
    slot('pitch-01-full', '18:00', '19:00', 22),
    slot('pitch-01-full', '19:00', '20:00', 22),
  ],
  staffWindows: [{ facilityId: 'pool-01', startAt: t('16:30'), endAt: t('21:00') }],
  requests: ILLUSTRATIVE_REQUESTS.map(({ label: _l, ...r }) => r),
  options: { slotMode: 'EXACT_SLOTS' },
};
