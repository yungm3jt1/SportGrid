// DEMO: sposób wejścia znany PRZED rezerwacją — usunie go pole `accessMethod` w Facility z /api/v1 (dziś /devices zwraca [] bez aktywnego biletu).

export type AccessKind = "gate" | "qr";

/** Tabela z seeda: furtka/zamek otwierany z telefonu vs kod QR sprawdzany przez pracownika. */
const DEMO_ACCESS: Record<string, AccessKind> = {
  "pitch-01": "gate",
  "pitch-02": "gate",
  "hall-01": "gate",
  "hall-02": "gate",
  "pool-01": "qr",
};

/** Nieznany obiekt: basen → QR (wejście przez kasę), reszta → furtka. */
export function accessFor(facilityId: string, kind: string): AccessKind {
  return DEMO_ACCESS[facilityId] ?? (kind === "POOL" ? "qr" : "gate");
}
