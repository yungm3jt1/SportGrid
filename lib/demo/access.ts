// DEMO: sposób wejścia znany PRZED rezerwacją — usunie go pole `accessMethod` w Facility z /api/v1 (dziś /devices zwraca [] bez aktywnego biletu).

import type { FacilitySource } from "@/lib/client";

export type AccessKind = "gate" | "qr";

/** Tabela z seeda: furtka/zamek otwierany z telefonu vs kod QR sprawdzany przez pracownika. */
const DEMO_ACCESS: Record<string, AccessKind> = {
  "pitch-01": "gate",
  "pitch-02": "gate",
  "hall-01": "gate",
  "hall-02": "gate",
  "pool-01": "qr",
};

/**
 * Nieznany obiekt: basen → QR (wejście przez kasę), reszta → furtka.
 * Obiekty z OSM nie mają żadnych urządzeń (import ich nie tworzy), więc zawsze QR —
 * „Otwórz furtkę” prowadziłoby do furtki, której nie ma.
 */
export function accessFor(facilityId: string, kind: string, source: FacilitySource = "PILOT"): AccessKind {
  if (source === "OSM") return "qr";
  return DEMO_ACCESS[facilityId] ?? (kind === "POOL" ? "qr" : "gate");
}
