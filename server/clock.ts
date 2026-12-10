/**
 * Serwerowy zegar — jedyne źródło „teraz” dla reguł (hold, bilety, TTL komend).
 *
 * Tryby:
 *  - REAL: zegar systemowy (domyślnie, zawsze w produkcji).
 *  - DEMO_OFFSET: tylko gdy DEMO_MODE=true i ustawiono DEMO_CLOCK_START (ISO z offsetem).
 *    Czas serwera startuje od tej chwili i płynie w realnym tempie — pozwala pokazać np. wieczorny
 *    slot podczas prezentacji w południe, bez łamania żadnej reguły. Kontrolowany wyłącznie po stronie
 *    serwera (env), nigdy z żądania. /api/v1/meta raportuje tryb, żeby UI mógł to oznaczyć.
 *  - TEST: ustawiany w testach (setTestNow).
 */
import { isDemoModeEnabled } from "./config";

let testNow: Date | null = null;

/**
 * Start procesu — wspólny dla WSZYSTKICH modułów w procesie. Uwaga: Next ładuje bundle tras osobno,
 * więc stała modułowa (Date.now() przy imporcie) dawałaby różne zegary w różnych trasach.
 * performance.timeOrigin jest jeden na proces.
 */
const processStart = Math.round(performance.timeOrigin);

function demoBase(): number | null {
  // ta sama blokada co logowanie demo: w produkcji wymaga DEMO_DEPLOYMENT_ACK
  if (!isDemoModeEnabled()) return null;
  const raw = process.env.DEMO_CLOCK_START?.trim();
  if (!raw) return null;
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t : null;
}

export function now(): Date {
  if (testNow) return new Date(testNow.getTime());
  const base = demoBase();
  if (base !== null) return new Date(base + (Date.now() - processStart));
  return new Date();
}

export function clockMode(): "REAL" | "DEMO_OFFSET" | "TEST" {
  if (testNow) return "TEST";
  return demoBase() !== null ? "DEMO_OFFSET" : "REAL";
}

/** Tylko dla testów (NODE_ENV=test). */
export function setTestNow(d: Date | null): void {
  if (process.env.NODE_ENV !== "test" && process.env.VITEST !== "true") {
    throw new Error("setTestNow is only allowed in tests");
  }
  testNow = d ? new Date(d.getTime()) : null;
}

export function advanceTestClock(ms: number): void {
  if (!testNow) throw new Error("test clock not set");
  setTestNow(new Date(testNow.getTime() + ms));
}
