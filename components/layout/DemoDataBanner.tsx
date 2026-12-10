import type { MetaResponse } from "@/lib/client";
import { formatDateTime } from "@/lib/client";

/**
 * Stałe oznaczenie danych. Wszystkie dane pochodzą z syntetycznego seeda (GET /meta) —
 * nigdy nie prezentujemy ich jako danych lub statystyk MOSiR.
 * Zegar demo (clockMode=DEMO_OFFSET) jest oznaczany jawnie.
 */
export function DemoDataBanner({ meta }: { meta?: MetaResponse | null }) {
  const demoClock = meta?.clockMode === "DEMO_OFFSET";
  return (
    <div role="note" className="border-b border-warn/25 bg-warn-soft px-4 py-1.5 text-center text-xs text-ink">
      <strong>Dane demonstracyjne</strong> — szkoły, osoby, rezerwacje i urządzenia są syntetyczne
      {meta?.seed != null && <> (ziarno {meta.seed})</>}. To nie są dane ani statystyki MOSiR.
      {demoClock && meta && (
        <>
          {" "}
          <strong>Zegar demo:</strong> czas serwera {formatDateTime(meta.serverNow)}.
        </>
      )}
    </div>
  );
}
