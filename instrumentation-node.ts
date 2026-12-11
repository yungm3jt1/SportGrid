/**
 * [v0.4] Scheduler CONTROL w procesie Node: wygaszanie TTL poleceń, detekcja offline ESP32, automatyzacje.
 * Ładowany WYŁĄCZNIE z instrumentation.ts wewnątrz `if (process.env.NEXT_RUNTIME === "nodejs")` —
 * dzięki temu webpack nie próbuje pakować kodu serwera (node:crypto, Prisma) do bundla Edge.
 * Jeden interwał na proces (flaga globalThis przeżywa HMR).
 */
import { runControlTick } from "./server/services/automation";
import { now } from "./server/clock";

export function startControlTick(): void {
  if (process.env.CONTROL_TICK_DISABLED === "true") return;
  const g = globalThis as unknown as { __sgControlTick?: ReturnType<typeof setInterval>; __sgControlTickBusy?: boolean };
  if (g.__sgControlTick) return;
  const ms = Number(process.env.CONTROL_TICK_MS ?? 5000);
  g.__sgControlTick = setInterval(
    () => {
      // wolna baza nie może spiętrzyć ticków
      if (g.__sgControlTickBusy) return;
      g.__sgControlTickBusy = true;
      runControlTick(now())
        .catch((e) => console.error("[control-tick]", e instanceof Error ? e.message : e))
        .finally(() => {
          g.__sgControlTickBusy = false;
        });
    },
    Number.isFinite(ms) && ms >= 1000 ? ms : 5000,
  );
}
