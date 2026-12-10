"use client";

import { useId, useState } from "react";

export interface Bar {
  key: string;
  label: string;
  /** krótka etykieta osi (np. dzień) */
  tick?: string;
  value: number;
  /** tekst tooltipa i tabeli */
  display: string;
  detail?: string;
}

/**
 * Prosty wykres słupkowy (jedna seria, jeden kolor — slot 1 palety: teal).
 * Hover/focus → tooltip; zawsze dostępny widok tabeli (kontrast koloru nie jest jedynym nośnikiem).
 * Znaczniki: cienkie słupki, zaokrąglony koniec 4 px przy wartości, 2 px przerwy, siatka recesywna.
 */
export function BarChart({
  bars,
  max,
  height = 180,
  title,
  valueLabel,
  formatAxis,
}: {
  bars: Bar[];
  max?: number;
  height?: number;
  title: string;
  valueLabel: string;
  formatAxis: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const id = useId();
  const top = max ?? Math.max(1e-9, ...bars.map((b) => b.value));
  const ticks = [0, 0.5, 1].map((f) => f * top);
  const everyNth = Math.max(1, Math.ceil(bars.length / 12));

  return (
    <figure className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <figcaption id={id} className="text-sm font-medium">
          {title}
        </figcaption>
        <button type="button" className="text-sm text-brand hover:underline" onClick={() => setTable((t) => !t)} aria-expanded={table}>
          {table ? "Pokaż wykres" : "Pokaż tabelę"}
        </button>
      </div>
      {table ? (
        <div className="max-h-72 overflow-auto rounded-md border border-line">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-sunken text-left text-ink-muted">
              <tr>
                <th className="px-3 py-1.5 font-medium">Dzień</th>
                <th className="px-3 py-1.5 text-right font-medium">{valueLabel}</th>
                <th className="px-3 py-1.5 font-medium">Szczegóły</th>
              </tr>
            </thead>
            <tbody>
              {bars.map((b) => (
                <tr key={b.key} className="border-t border-line">
                  <td className="px-3 py-1.5">{b.label}</td>
                  <td className="px-3 py-1.5 text-right tabular">{b.display}</td>
                  <td className="px-3 py-1.5 text-ink-muted">{b.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative" role="img" aria-labelledby={id} aria-describedby={`${id}-desc`}>
          <p id={`${id}-desc`} className="sr-only">
            {bars.length} wartości. Użyj przycisku „Pokaż tabelę”, aby odczytać wszystkie dane.
          </p>
          <div className="flex">
            <div className="relative w-10 shrink-0 text-right text-xs tabular text-ink-subtle" style={{ height }}>
              {ticks.map((t) => (
                <span key={t} className="absolute right-1.5 -translate-y-1/2" style={{ top: `${100 - (t / top) * 100}%` }}>
                  {formatAxis(t)}
                </span>
              ))}
            </div>
            <div className="relative flex-1" style={{ height }} onMouseLeave={() => setHover(null)}>
              {ticks.map((t) => (
                <span key={t} aria-hidden="true" className="absolute inset-x-0 border-t border-line" style={{ top: `${100 - (t / top) * 100}%` }} />
              ))}
              <div className="absolute inset-0 flex items-end gap-[2px]">
                {bars.map((b, i) => (
                  <button
                    key={b.key}
                    type="button"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="group relative flex h-full flex-1 items-end"
                    onMouseEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                  >
                    <span
                      className={`block w-full rounded-t-[4px] ${hover === i ? "bg-brand-hover" : "bg-brand"}`}
                      style={{ height: `${Math.max(b.value > 0 ? 1.5 : 0, (b.value / top) * 100)}%` }}
                    />
                  </button>
                ))}
              </div>
              {hover !== null && bars[hover] && (
                <div
                  className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs shadow-pop"
                  style={{ left: `${((hover + 0.5) / bars.length) * 100}%` }}
                >
                  <p className="font-medium text-ink">{bars[hover].label}</p>
                  <p className="tabular text-ink">
                    {valueLabel}: {bars[hover].display}
                  </p>
                  {bars[hover].detail && <p className="text-ink-muted">{bars[hover].detail}</p>}
                </div>
              )}
            </div>
          </div>
          <div className="ml-10 flex gap-[2px] pt-1">
            {bars.map((b, i) => (
              <span key={b.key} className="flex-1 truncate text-center text-[11px] text-ink-subtle">
                {i % everyNth === 0 ? b.tick ?? "" : ""}
              </span>
            ))}
          </div>
        </div>
      )}
    </figure>
  );
}
