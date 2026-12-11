"use client";

import Link from "next/link";
import { useRef, type KeyboardEvent, type ReactNode } from "react";

/** Styl zakładki z projektu: aktywna biała z podkreśleniem inset, nieaktywna #8A8A93. */
export const tabStyle = (on: boolean) => (on ? { color: "#EDEDEF", boxShadow: "inset 0 -2px 0 #EDEDEF" } : { color: "#8A8A93" });

/**
 * Zakładki w stanie (np. Finanse: Przegląd / Rejestr / Symulator ROI / Porównanie).
 * role=tablist/tab + aria-selected + strzałki ←/→ (projekt nie miał ról — poprawka a11y).
 * Panel treści renderuje wywołujący: <div role="tabpanel" id={`${idBase}-panel`} aria-labelledby={`${idBase}-${value}`}>.
 */
export function Tabs<K extends string>({ items, value, onChange, label, idBase }: { items: readonly (readonly [K, string])[]; value: K; onChange: (k: K) => void; label: string; idBase: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = items.findIndex((t) => t[0] === value);
    const n = items[(i + (e.key === "ArrowRight" ? 1 : items.length - 1)) % items.length][0];
    onChange(n);
    requestAnimationFrame(() => ref.current?.querySelector<HTMLButtonElement>(`#${CSS.escape(`${idBase}-${n}`)}`)?.focus());
  };
  return (
    <div className="tabs" role="tablist" aria-label={label} ref={ref} onKeyDown={onKey}>
      {items.map(([k, l]) => (
        <button
          key={k}
          type="button"
          role="tab"
          id={`${idBase}-${k}`}
          aria-selected={k === value}
          aria-controls={`${idBase}-panel`}
          tabIndex={k === value ? 0 : -1}
          style={tabStyle(k === value)}
          onClick={() => onChange(k)}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

/**
 * Zakładki jako linki (stan w URL, np. /operator/facilities/[id]?tab=finance) — działa wstecz/odśwież.
 * Wygląd identyczny jak Tabs; aria-current="page" na aktywnej.
 */
export function TabLinks<K extends string>({ items, value, hrefFor, label }: { items: readonly (readonly [K, string])[]; value: K; hrefFor: (k: K) => string; label: string }) {
  return (
    <nav aria-label={label}>
      <div className="tabs">
        {items.map(([k, l]) => (
          <Link key={k} href={hrefFor(k)} scroll={false} aria-current={k === value ? "page" : undefined} style={tabStyle(k === value)}>
            {l}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** Styl przycisku segmentu z projektu: aktywny #232327/#EDEDEF, nieaktywny #A1A1AA. */
export const segStyle = (on: boolean) => (on ? { background: "#232327", color: "#EDEDEF" } : { color: "#A1A1AA" });

/**
 * Przełącznik segmentowy (.seg), np. filtry statusu z licznikiem, Lista/Mapa, Moc/Koszt.
 * aria-pressed na przyciskach; grupa z etykietą.
 */
export function Seg<K extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: readonly { k: K; l: ReactNode; n?: ReactNode }[];
  value: K;
  onChange: (k: K) => void;
  label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {items.map((it) => (
        <button key={it.k} type="button" aria-pressed={it.k === value} style={segStyle(it.k === value)} onClick={() => onChange(it.k)}>
          {it.l}
          {it.n !== undefined && <span className="cnt">{it.n}</span>}
        </button>
      ))}
    </div>
  );
}
