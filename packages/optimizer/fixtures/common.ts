/**
 * DANE DEMO — fikcyjne zasoby, ceny i godziny. Identyfikatory obiektów zgodne z seedem kontraktu
 * (pitch-01, pitch-02, hall-01, hall-02, pool-01). Identyfikatory zasobów są propozycją dla Agenta 2.
 */
import type { DemandRequest, OptimizerResource } from '../src/types.ts';

/** Dzień demo (poniedziałek). Grudzień = CET (UTC+1). */
export const DEMO_DATE = '2026-12-14';

/** Czas lokalny Warszawy (HH:MM, dzień demo) → ISO UTC. */
export function at(hhmm: string, date = DEMO_DATE): string {
  return new Date(`${date}T${hhmm}:00+01:00`).toISOString();
}

export const RESOURCES: Record<string, OptimizerResource> = {
  'pitch-01-field': {
    id: 'pitch-01-field', facilityId: 'pitch-01', facilityKind: 'PITCH', mode: 'EXCLUSIVE', sports: ['football', 'running'],
    capacity: 30, priceGrossGrosze: 12000, durationMinutes: 60, bufferMinutes: 15, requiresStaff: false,
  },
  'pitch-02-field': {
    id: 'pitch-02-field', facilityId: 'pitch-02', facilityKind: 'PITCH', mode: 'EXCLUSIVE', sports: ['football', 'running'],
    capacity: 30, priceGrossGrosze: 10000, durationMinutes: 60, bufferMinutes: 15, requiresStaff: false,
  },
  'hall-01-main': {
    id: 'hall-01-main', facilityId: 'hall-01', facilityKind: 'HALL', mode: 'EXCLUSIVE', sports: ['volleyball', 'basketball', 'futsal', 'badminton', 'handball'],
    capacity: 24, priceGrossGrosze: 15000, durationMinutes: 60, bufferMinutes: 10, requiresStaff: false,
  },
  'hall-02-main': {
    id: 'hall-02-main', facilityId: 'hall-02', facilityKind: 'HALL', mode: 'EXCLUSIVE', sports: ['volleyball', 'basketball', 'futsal', 'badminton', 'handball'],
    capacity: 14, priceGrossGrosze: 9000, durationMinutes: 60, bufferMinutes: 10, requiresStaff: false,
  },
  'pool-01-open': {
    id: 'pool-01-open', facilityId: 'pool-01', facilityKind: 'POOL', mode: 'CAPACITY', sports: ['swimming'],
    capacity: 30, priceGrossGrosze: 1500, durationMinutes: 60, bufferMinutes: 0, requiresStaff: true,
  },
};

let seq = 0;
/** Fabryka żądań — createdAt rośnie, więc kolejność wywołań = kolejność zgłoszeń (FIFO). */
export function req(p: Partial<DemandRequest> & Pick<DemandRequest, 'id' | 'requestedSport' | 'earliestStart' | 'latestEnd' | 'durationMinutes' | 'partySize'>): DemandRequest {
  seq++;
  return {
    preferredFacilityIds: [],
    flexibilityMinutes: 0,
    createdAt: new Date(Date.UTC(2026, 11, 10, 9, 0, seq)).toISOString(),
    ...p,
  };
}

/**
 * Siatka slotów jak w backendzie (server/domain/slots.ts → gridSlots): od początku okna co
 * (durationMinutes + bufferMinutes), slot musi zmieścić się w oknie. Godziny lokalne Warszawy.
 */
export function grid(
  res: OptimizerResource,
  windowFrom: string,
  windowTo: string,
  remainingCapacity = res.mode === 'EXCLUSIVE' ? res.capacity : res.capacity,
  date = DEMO_DATE,
): { resourceId: string; startAt: string; endAt: string; remainingCapacity: number }[] {
  const out = [];
  const step = res.durationMinutes + res.bufferMinutes;
  const end = Date.parse(at(windowTo, date));
  for (let s = Date.parse(at(windowFrom, date)); s + res.durationMinutes * 60_000 <= end; s += step * 60_000) {
    out.push({ resourceId: res.id, startAt: new Date(s).toISOString(), endAt: new Date(s + res.durationMinutes * 60_000).toISOString(), remainingCapacity });
  }
  return out;
}
