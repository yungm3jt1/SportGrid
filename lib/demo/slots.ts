// DEMO: siatka godzin dnia + powód niedostępności ("Zajęcia szkolne" vs "Zajęte") — usunie ją endpoint
// GET /api/v1/availability zwracający także zajęte sloty z polem `reason` (dziś zajęte sloty po prostu znikają).
//
// Dlaczego budujemy siatkę sami: /availability zwraca tylko WOLNE sloty, a prototyp pokazuje wszystkie
// godziny dnia (zajęte wyszarzone). Odtwarzamy więc siatkę tak samo jak serwer (server/domain/slots.ts):
// start okna MOSiR, krok = durationMinutes + bufferMinutes, slot musi zmieścić się w oknie.

import { warsawToUtc, type Facility, type Resource, type School } from "@/lib/client";
import { weekdayOfYmd } from "./content";

export interface GridSlot {
  startAt: string;
  endAt: string;
  /** Minuty od północy (czas warszawski) — wygodne do porównań i etykiet. */
  startMin: number;
  endMin: number;
}

/** DEMO: zajęcia szkolne z seeda (dzień tygodnia 0 = niedziela). */
const DEMO_SCHOOL_CLASSES: ReadonlyArray<{ resourceId: string; weekday: number; from: number; to: number }> = [
  { resourceId: "pitch-01-full", weekday: 2, from: 16 * 60, to: 17 * 60 }, // wt 16:00–17:00
  { resourceId: "hall-01-main", weekday: 4, from: 17 * 60, to: 18 * 60 + 30 }, // czw 17:00–18:30
  { resourceId: "hall-02-main", weekday: 3, from: 15 * 60 + 30, to: 17 * 60 + 30 }, // śr 15:30–17:30
  { resourceId: "pool-01-session", weekday: 5, from: 16 * 60, to: 17 * 60 }, // pt 16:00–17:00
];

const toMin = (hm: string) => {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
};

/** Okno MOSiR dla dnia: dni robocze vs weekend (null = obiekt zamknięty). */
export function dayWindow(school: School | undefined, ymd: string): { from: number; to: number } | null {
  if (!school) return null;
  const dow = weekdayOfYmd(ymd);
  const r = school.rules;
  if (dow === 0 || dow === 6) {
    return r.weekendFrom && r.weekendTo ? { from: toMin(r.weekendFrom), to: toMin(r.weekendTo) } : null;
  }
  return { from: toMin(r.weekdayFrom), to: toMin(r.weekdayTo) };
}

/** Wszystkie sloty zasobu w danym dniu (wolne i zajęte), rosnąco. */
export function buildDayGrid(resource: Resource, facility: Facility, school: School | undefined, ymd: string): GridSlot[] {
  const win = dayWindow(school, ymd);
  if (!win) return [];
  const step = resource.durationMinutes + facility.rules.bufferMinutes;
  const out: GridSlot[] = [];
  for (let s = win.from; s + resource.durationMinutes <= win.to; s += step) {
    const e = s + resource.durationMinutes;
    out.push({
      startAt: warsawToUtc(ymd, Math.floor(s / 60), s % 60),
      endAt: warsawToUtc(ymd, Math.floor(e / 60), e % 60),
      startMin: s,
      endMin: e,
    });
  }
  return out;
}

/** Etykieta niedostępnego slotu: "Zajęcia szkolne", gdy nachodzi na zajęcia z tabeli, inaczej "Zajęte". */
export function blockedLabel(resourceId: string, ymd: string, slot: Pick<GridSlot, "startMin" | "endMin">): string {
  const dow = weekdayOfYmd(ymd);
  const school = DEMO_SCHOOL_CLASSES.some(
    (c) => c.resourceId === resourceId && c.weekday === dow && slot.startMin < c.to && c.from < slot.endMin,
  );
  return school ? "Zajęcia szkolne" : "Zajęte";
}
