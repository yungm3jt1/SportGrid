"use client";

import type { ReactNode } from "react";
import { cn } from "../ui/cn";

export type TimelineTone = "school" | "mosir" | "maintenance" | "booking" | "hold" | "fifo" | "algo" | "changed" | "muted";

export interface TimelineRow {
  id: string;
  label: ReactNode;
  sublabel?: ReactNode;
}

export interface TimelineItem {
  id: string;
  rowId: string;
  /** minuty od północy (czas lokalny) */
  startMin: number;
  endMin: number;
  tone: TimelineTone;
  /** tło pasa (np. okno MOSiR) — rysowane pod elementami, bez interakcji */
  band?: boolean;
  label?: string;
  /** pełny opis dla czytnika ekranu i tooltipa */
  title: string;
  onClick?: () => void;
  testId?: string;
}

const TONE: Record<TimelineTone, string> = {
  school: "bg-layer-school-soft border-layer-school/50 text-layer-school",
  mosir: "bg-layer-mosir-soft/70",
  maintenance: "border-layer-maintenance/60 text-warn [background:repeating-linear-gradient(135deg,var(--color-layer-maintenance-soft)_0_6px,#fff_6px_10px)]",
  booking: "bg-brand border-brand text-white",
  hold: "bg-surface border-brand border-dashed text-brand-ink",
  fifo: "bg-[#a9aeab] border-[#8e938f] text-ink",
  algo: "bg-brand border-brand text-white",
  changed: "bg-brand border-ink text-white ring-2 ring-ink/70 ring-offset-1",
  muted: "bg-sunken border-line-strong text-ink-muted",
};

/**
 * Oś czasu: wiersze (dni lub zasoby) × godziny. Kontener ma celowy poziomy scroll na wąskich ekranach,
 * strona nie. Elementy to przyciski z pełnym opisem (aria-label + title), kolor nigdy nie jest jedynym nośnikiem — etykiety w legendzie.
 */
export function Timeline({
  rows,
  items,
  fromMin = 7 * 60,
  toMin = 22 * 60,
  rowHeight = 44,
  emptyRowText,
  ariaLabel,
  nowMin,
  bare,
}: {
  rows: TimelineRow[];
  items: TimelineItem[];
  fromMin?: number;
  toMin?: number;
  rowHeight?: number;
  emptyRowText?: string;
  ariaLabel: string;
  /** pionowa linia „teraz” (minuty od północy) */
  nowMin?: number;
  /** bez ramki zewnętrznej (osadzenie w sekcji) */
  bare?: boolean;
}) {
  const span = toMin - fromMin;
  const pct = (m: number) => `${((Math.min(Math.max(m, fromMin), toMin) - fromMin) / span) * 100}%`;
  const hours: number[] = [];
  for (let h = Math.ceil(fromMin / 60); h <= Math.floor(toMin / 60); h++) hours.push(h);

  return (
    <div className={cn("relative overflow-x-auto bg-surface", !bare && "rounded-lg border border-line")} role="region" aria-label={ariaLabel} tabIndex={0}>
      <div className={bare ? "min-w-[620px]" : "min-w-[760px]"}>
        <div className="flex border-b border-line">
          <div className="w-40 shrink-0 border-r border-line" />
          <div className="relative h-7 flex-1">
            {hours.filter((h) => h * 60 > fromMin && h * 60 < toMin).map((h) => (
              <span key={h} className={cn("absolute top-1.5 text-xs tabular text-ink-subtle", h * 60 >= toMin ? "-translate-x-full pr-1" : h * 60 <= fromMin ? "pl-1" : "-translate-x-1/2")} style={{ left: pct(h * 60) }}>
                {h}:00
              </span>
            ))}
          </div>
        </div>
        <ul>
          {rows.map((row) => {
            const rowItems = items.filter((i) => i.rowId === row.id && i.endMin > fromMin && i.startMin < toMin);
            const bands = rowItems.filter((i) => i.band);
            const marks = rowItems.filter((i) => !i.band);
            return (
              <li key={row.id} className="flex border-b border-line last:border-b-0">
                <div className="w-40 shrink-0 border-r border-line px-3 py-1.5">
                  <div className="truncate text-sm font-medium">{row.label}</div>
                  {row.sublabel && <div className="truncate text-xs text-ink-muted">{row.sublabel}</div>}
                </div>
                <div className="relative flex-1" style={{ height: rowHeight }}>
                  {hours.map((h) => (
                    <span key={h} aria-hidden="true" className="absolute inset-y-0 border-l border-line/70" style={{ left: pct(h * 60) }} />
                  ))}
                  {nowMin !== undefined && nowMin > fromMin && nowMin < toMin && (
                    <span aria-hidden="true" className="absolute inset-y-0 z-10 w-0.5 bg-danger/80" style={{ left: pct(nowMin) }} />
                  )}
                  {bands.map((b) => (
                    <span
                      key={b.id}
                      aria-hidden="true"
                      title={b.title}
                      className={cn("absolute inset-y-0", TONE[b.tone])}
                      style={{ left: pct(b.startMin), width: `calc(${pct(b.endMin)} - ${pct(b.startMin)})` }}
                    />
                  ))}
                  {marks.length === 0 && emptyRowText && <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-ink-subtle">{emptyRowText}</span>}
                  {marks.map((it) => {
                    const style = { left: `calc(${pct(it.startMin)} + 1px)`, width: `calc(${pct(it.endMin)} - ${pct(it.startMin)} - 2px)` };
                    const cls = cn(
                      "absolute top-1.5 bottom-1.5 flex items-center overflow-hidden rounded-[4px] border px-1.5 text-left text-xs font-medium leading-tight",
                      TONE[it.tone],
                    );
                    return it.onClick ? (
                      <button key={it.id} type="button" onClick={it.onClick} title={it.title} aria-label={it.title} className={cn(cls, "hover:brightness-95")} style={style} data-testid={it.testId}>
                        <span className="truncate">{it.label}</span>
                      </button>
                    ) : (
                      <span key={it.id} title={it.title} role="img" aria-label={it.title} className={cls} style={style} data-testid={it.testId}>
                        <span className="truncate">{it.label}</span>
                      </span>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

export function Legend({ items }: { items: { tone: TimelineTone; label: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-ink-muted" aria-label="Legenda">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={cn("inline-block h-3 w-5 rounded-[3px] border", TONE[i.tone])} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}
