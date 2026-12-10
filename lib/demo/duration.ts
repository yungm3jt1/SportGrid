// DEMO: wybór 60/90 min biletu na basen — usunie go zasób basenu z kilkoma długościami sesji w /api/v1 (dziś backend ma jedną sesję 45 min).
// Pod spodem zawsze rezerwujemy JEDNĄ sesję basenu; długość zmienia tylko wyświetlaną cenę i zakres godzin.

export type DemoDuration = 60 | 90;

/** Dosłownie `durData` z prototypu: [etykieta, mnożnik ceny]. */
export const DEMO_DURATIONS: ReadonlyArray<{ min: DemoDuration; label: string; multiplier: number }> = [
  { min: 60, label: "60 min", multiplier: 1 },
  { min: 90, label: "90 min", multiplier: 1.5 },
];

/** Mnożnik ceny z DEMO_DURATIONS — jedno źródło dla etykiet chipów i sumy zamówienia. */
export function durationMultiplier(min: DemoDuration): number {
  return DEMO_DURATIONS.find((d) => d.min === min)?.multiplier ?? 1;
}
