import type { CSSProperties, ReactNode } from "react";
import { Tag, type TagKind } from "./Tag";

/** Pasek KPI: .card z siatką auto-fit (projekt: minmax(150px|170px,1fr)); pierwszy .kpi bez lewej kreski. */
export function KpiStrip({ min = 150, children, style, label }: { min?: number; children: ReactNode; style?: CSSProperties; label?: string }) {
  return (
    <div className="card" role={label ? "group" : undefined} aria-label={label} style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit,minmax(${min}px,1fr))`, ...style }}>
      {children}
    </div>
  );
}

/** Kreskowanie „prognozy” (ostatni KPI finansowy w cc). */
export const KPI_HATCH = "repeating-linear-gradient(135deg,transparent 0 6px,rgba(122,162,247,.035) 6px 7px)";

/**
 * Pojedyncze KPI (.kpi): etykieta .lbl (opcjonalnie z plakietką w .kh), wartość .kv (+ jednostka), podpis .ks.
 * `first` usuwa lewą kreskę (border-left:0) jak pierwszy element paska.
 */
export function Kpi({
  label,
  tag,
  tagText,
  value,
  unit,
  sub,
  valueStyle,
  first,
  style,
  live,
}: {
  label: ReactNode;
  tag?: TagKind;
  tagText?: ReactNode;
  value: ReactNode;
  /** jednostka małym szarym (projekt: font-size:13px;color:#8A8A93;font-weight:500) */
  unit?: ReactNode;
  sub?: ReactNode;
  valueStyle?: CSSProperties;
  first?: boolean;
  style?: CSSProperties;
  /** aria-live dla wartości zmieniających się na żywo */
  live?: boolean;
}) {
  return (
    <div className="kpi" style={{ ...(first ? { borderLeft: 0 } : null), ...style }}>
      {tag ? (
        <div className="kh">
          <span className="lbl">{label}</span>
          <Tag kind={tag}>{tagText}</Tag>
        </div>
      ) : (
        <span className="lbl">{label}</span>
      )}
      <span className="kv" style={valueStyle} aria-live={live ? "polite" : undefined}>
        {value}
        {unit !== undefined && (
          <>
            {" "}
            <span style={{ fontSize: 13, color: "#8A8A93", fontWeight: 500 }}>{unit}</span>
          </>
        )}
      </span>
      {sub !== undefined && <span className="ks">{sub}</span>}
    </div>
  );
}

/** Pasek postępu (tor #232327, wypełnienie #B4B4BC) — obłożenie, pewność rekomendacji. */
export function Bar({ pct, width, height = 3, track = "#232327", fill = "#B4B4BC", style, label }: { pct: number | null; width?: number | string; height?: number; track?: string; fill?: string; style?: CSSProperties; label?: string }) {
  const p = Math.max(0, Math.min(100, pct ?? 0));
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ display: "block", height, background: track, borderRadius: 2, width, ...style }}
    >
      <span style={{ display: "block", height, borderRadius: 2, background: fill, width: p + "%" }} />
    </span>
  );
}
