import type { ReactNode } from "react";
import { cn } from "./cn";

/**
 * Pochodzenie liczby — WYMAGANE. Kafelek bez źródła nie istnieje,
 * żeby żadna liczba syntetyczna nie wyglądała jak statystyka MOSiR.
 *  - computed:  policzone przez backend z danych syntetycznych (np. /reports/summary)
 *  - benchmark: wynik algorytmu vs FIFO na tym samym syntetycznym zbiorze
 *  - live:      bieżący stan z API (np. liczba urządzeń offline)
 */
export type MetricSource = "computed" | "benchmark" | "live";

const SOURCE_LABEL: Record<MetricSource, string> = {
  computed: "Obliczone z danych syntetycznych",
  benchmark: "Benchmark na danych syntetycznych",
  live: "Stan bieżący (demo)",
};

export function MetricTile({
  label,
  value,
  detail,
  source,
  className,
  testId,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  source: MetricSource;
  className?: string;
  testId?: string;
}) {
  return (
    <div data-testid={testId} className={cn("flex flex-col rounded-lg border border-line bg-surface p-4 shadow-card", className)}>
      <p className="text-sm text-ink-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular text-ink">{value}</p>
      {detail && <p className="mt-0.5 text-sm text-ink-muted">{detail}</p>}
      <p className="mt-auto pt-2 text-xs text-ink-subtle">{SOURCE_LABEL[source]}</p>
    </div>
  );
}
