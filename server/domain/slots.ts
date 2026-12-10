/**
 * Czysta logika slotów (bez DB) — współdzielona przez /availability, hold i wejście optymalizatora.
 *
 * Model:
 *  - Okna OPERATOR (MOSiR) definiują, kiedy zasób jest udostępniany po lekcjach.
 *  - Siatka slotów: od początku okna co (durationMinutes + bufferMinutes), slot mieści się w oknie.
 *  - Blokady SCHOOL/MAINTENANCE mają pierwszeństwo; kolidują z [start - bufor, end + bufor).
 *  - EXCLUSIVE: żadna aktywna rezerwacja (CONFIRMED lub HOLD przed wygaśnięciem) w [start - bufor, end + bufor).
 *  - CAPACITY: suma partySize aktywnych rezerwacji nakładających się na [start, end) + partySize <= capacity.
 * Przedziały półotwarte [start, end).
 */
import { addMinutes, overlaps } from "../time";

export interface Interval {
  startAt: Date;
  endAt: Date;
}

export interface SlotResource {
  id: string;
  mode: "EXCLUSIVE" | "CAPACITY";
  capacity: number;
  durationMinutes: number;
  priceGrossGrosze: number;
  bufferMinutes: number;
}

export interface ActiveBooking extends Interval {
  id: string;
  partySize: number;
}

export type SlotVerdict =
  | { ok: true; remainingCapacity: number }
  | { ok: false; reason: "BLOCKED" | "SLOT_TAKEN" | "CAPACITY_EXCEEDED"; conflictIds: string[]; remainingCapacity: number };

export function gridSlots(windows: Interval[], durationMinutes: number, bufferMinutes: number): Interval[] {
  const step = durationMinutes + bufferMinutes;
  const seen = new Set<number>();
  const out: Interval[] = [];
  const sorted = [...windows].sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
  for (const w of sorted) {
    for (let s = w.startAt; addMinutes(s, durationMinutes) <= w.endAt; s = addMinutes(s, step)) {
      const key = s.getTime();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ startAt: s, endAt: addMinutes(s, durationMinutes) });
    }
  }
  return out.sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
}

/** Czy [start,end) jest dokładnie slotem siatki któregoś okna operatora */
export function isGridSlot(slot: Interval, windows: Interval[], durationMinutes: number, bufferMinutes: number): boolean {
  const relevant = windows.filter((w) => w.startAt <= slot.startAt && slot.endAt <= w.endAt);
  return gridSlots(relevant, durationMinutes, bufferMinutes).some(
    (g) => g.startAt.getTime() === slot.startAt.getTime() && g.endAt.getTime() === slot.endAt.getTime(),
  );
}

export function evaluateSlot(
  slot: Interval,
  resource: SlotResource,
  blockers: (Interval & { id: string })[],
  active: ActiveBooking[],
  partySize: number,
): SlotVerdict {
  const buf = resource.bufferMinutes;
  const padStart = addMinutes(slot.startAt, -buf);
  const padEnd = addMinutes(slot.endAt, buf);

  const blocking = blockers.filter((b) => overlaps(padStart, padEnd, b.startAt, b.endAt));
  if (blocking.length) {
    return { ok: false, reason: "BLOCKED", conflictIds: blocking.map((b) => b.id), remainingCapacity: 0 };
  }

  if (resource.mode === "EXCLUSIVE") {
    const clash = active.filter((b) => overlaps(padStart, padEnd, b.startAt, b.endAt));
    if (clash.length) {
      return { ok: false, reason: "SLOT_TAKEN", conflictIds: clash.map((b) => b.id), remainingCapacity: 0 };
    }
    if (partySize > resource.capacity) {
      return { ok: false, reason: "CAPACITY_EXCEEDED", conflictIds: [], remainingCapacity: resource.capacity };
    }
    return { ok: true, remainingCapacity: resource.capacity };
  }

  const used = active
    .filter((b) => overlaps(slot.startAt, slot.endAt, b.startAt, b.endAt))
    .reduce((sum, b) => sum + b.partySize, 0);
  const remaining = Math.max(0, resource.capacity - used);
  if (partySize > remaining) {
    return { ok: false, reason: "CAPACITY_EXCEEDED", conflictIds: [], remainingCapacity: remaining };
  }
  return { ok: true, remainingCapacity: remaining };
}

export function priceFor(resource: Pick<SlotResource, "mode" | "priceGrossGrosze">, partySize: number): number {
  return resource.mode === "CAPACITY" ? resource.priceGrossGrosze * partySize : resource.priceGrossGrosze;
}
