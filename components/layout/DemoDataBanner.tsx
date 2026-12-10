import type { MetaResponse } from "@/lib/client";
import { formatDateTime } from "@/lib/client";
import { cn } from "../ui/cn";

/**
 * Stałe oznaczenie danych. Wszystkie dane pochodzą z syntetycznego seeda (GET /meta) —
 * nigdy nie prezentujemy ich jako danych lub statystyk MOSiR. Zegar demo (DEMO_OFFSET) oznaczany jawnie.
 * `compact` — jedna linia (ekrany konsumenckie), pełna treść w atrybucie title.
 */
export function DemoDataBanner({ meta, compact, tone = "light" }: { meta?: MetaResponse | null; compact?: boolean; tone?: "light" | "dark" }) {
  const demoClock = meta?.clockMode === "DEMO_OFFSET";
  const full = `Dane demonstracyjne — szkoły, osoby, rezerwacje i urządzenia są syntetyczne${meta?.seed != null ? ` (ziarno ${meta.seed})` : ""}. To nie są dane ani statystyki MOSiR.`;
  return (
    <div
      role="note"
      title={full}
      className={cn(
        "shrink-0 px-4 text-center text-xs",
        compact ? "py-1" : "py-1.5",
        tone === "dark" ? "border-b border-night-line bg-night-2 text-night-muted" : "border-b border-warn/20 bg-warn-soft text-ink",
      )}
    >
      {compact ? (
        <>
          <strong>Wersja demonstracyjna</strong> · dane syntetyczne, nie MOSiR
        </>
      ) : (
        <>
          <strong>Dane demonstracyjne</strong> — szkoły, osoby, rezerwacje i urządzenia są syntetyczne
          {meta?.seed != null && <> (ziarno {meta.seed})</>}. To nie są dane ani statystyki MOSiR.
        </>
      )}
      {demoClock && meta && (
        <>
          {" · "}
          <strong>Zegar demo:</strong> {formatDateTime(meta.serverNow)}
        </>
      )}
    </div>
  );
}
