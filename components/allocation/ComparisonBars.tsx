/**
 * Porównanie FIFO vs Algorytm — para poziomych słupków na miarę.
 * Kolory (walidowane validate_palette.js): algorytm #0f766e (teal, slot 1), FIFO #a9aeab (szary — wzorzec „emphasis”:
 * wyróżniamy wynik algorytmu, baseline wyciszony). CVD ΔE 20.7, normal ΔE 24.8. Szary ma kontrast < 3:1, więc
 * każdy słupek ma bezpośrednią etykietę wartości + legendę tekstową (tożsamość nigdy tylko kolorem).
 */
export interface ComparisonRow {
  label: string;
  fifo: number;
  algo: number;
  format: (v: number) => string;
  /** wspólna skala (np. łączna liczba zgłoszeń); domyślnie max z pary */
  max?: number;
  /** true, gdy mniejsza wartość jest lepsza */
  lowerIsBetter?: boolean;
}

export const FIFO_COLOR = "#a9aeab";
export const ALGO_COLOR = "#0f766e";

export function ComparisonLegend() {
  return (
    <ul className="flex flex-wrap gap-4 text-sm text-ink-muted" aria-label="Legenda">
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="inline-block h-3 w-5 rounded-[3px]" style={{ background: FIFO_COLOR }} />
        FIFO — kolejność zgłoszeń
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="inline-block h-3 w-5 rounded-[3px]" style={{ background: ALGO_COLOR }} />
        Algorytm alokacji
      </li>
    </ul>
  );
}

export function ComparisonBars({ rows, caption }: { rows: ComparisonRow[]; caption: string }) {
  return (
    <figure className="space-y-4">
      <figcaption className="sr-only">{caption}</figcaption>
      {rows.map((r) => {
        const max = Math.max(r.max ?? 0, r.fifo, r.algo, 1e-9);
        const diff = r.algo - r.fifo;
        const better = r.lowerIsBetter ? diff < 0 : diff > 0;
        return (
          <div key={r.label}>
            <div className="mb-1 flex items-baseline justify-between gap-2">
              <p className="text-sm font-medium">{r.label}</p>
              <p className={`text-sm tabular ${diff === 0 ? "text-ink-muted" : better ? "font-semibold text-brand-ink" : "text-warn"}`}>
                {diff === 0 ? "bez zmian" : `${diff > 0 ? "+" : "−"}${r.format(Math.abs(diff))}`}
              </p>
            </div>
            {(
              [
                ["FIFO", r.fifo, FIFO_COLOR],
                ["Algorytm", r.algo, ALGO_COLOR],
              ] as const
            ).map(([name, v, color]) => (
              <div key={name} className="mb-[2px] flex items-center gap-2">
                <span className="w-16 shrink-0 text-xs text-ink-muted">{name}</span>
                <div className="relative h-5 flex-1 rounded-r-[4px]">
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 rounded-r-[4px]"
                    style={{ width: `${Math.max(v > 0 ? 0.8 : 0, (v / max) * 100)}%`, background: color }}
                  />
                </div>
                <span className="w-24 shrink-0 text-right text-sm tabular text-ink">{r.format(v)}</span>
              </div>
            ))}
          </div>
        );
      })}
    </figure>
  );
}
