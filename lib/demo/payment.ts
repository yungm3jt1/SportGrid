// DEMO: metody płatności (BLIK / karta / przelew) — usunie je prawdziwa bramka płatności; backend ma tylko POST /bookings/{id}/pay z mockPaymentResult SUCCESS|FAILURE.

export const DEMO_CARD = "Karta •••• 4417";

/** [etykieta, podpis] dosłownie z prototypu; indeks = PayMethod (0 BLIK, 1 karta, 2 przelew). */
export const PAY_METHODS: ReadonlyArray<{ label: string; sub: string }> = [
  { label: "BLIK", sub: "Kod z aplikacji banku" },
  { label: DEMO_CARD, sub: "Zapisana karta demonstracyjna" },
  { label: "Przelew online", sub: "Przejście do banku" },
];

/** Nazwy metod na ekranie potwierdzenia: "Zapłacono 24,00 zł · BLIK". */
export const METHOD_NAMES = ["BLIK", "karta", "przelew"] as const;

/** Czasy z prototypu (ms). */
export const BLIK_BANK_WAIT_MS = 2400;
export const CARD_PROCESSING_MS = 1400;
export const FREE_BOOKING_MS = 700;

/**
 * DEMO: kod BLIK "000000" symuluje odrzuconą płatność (w prototypie był to przełącznik "Błąd płatności").
 * Każdy inny 6-cyfrowy kod = sukces. Karta i przelew zawsze kończą się sukcesem.
 */
export const BLIK_FAILURE_CODE = "000000";

export function mockPaymentResult(method: 0 | 1 | 2, blik: string): "SUCCESS" | "FAILURE" {
  return method === 0 && blik === BLIK_FAILURE_CODE ? "FAILURE" : "SUCCESS";
}
