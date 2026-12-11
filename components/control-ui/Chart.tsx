import type { CSSProperties, ReactNode } from "react";

export interface ChartTick {
  l: ReactNode;
  /** pozycja w %: dla osi Y „top”, dla osi X „left” */
  at: number | string;
}

export interface ChartPath {
  d: string;
  stroke?: string;
  width?: number;
  dash?: string;
  fill?: string;
}

const pct = (v: number | string) => (typeof v === "number" ? v + "%" : v);

/**
 * Wykres liniowy tak, jak rysuje go projekt: pudełko position:relative z etykietami osi jako HTML
 * (.mono 10.5px #8A8A93), liniami siatki #1A1A1E i SVG z preserveAspectRatio="none" + non-scaling-stroke.
 * Ścieżki licz LN()/AR() z lib/demo/control/format.
 *
 * Przykład (cc, moc 24 h): W=720 H=180, box margin „0 8px 20px 70px”, area fill rgba(237,237,239,.05),
 * porównanie #6B6B73 1.5 dash „4 4”, główna #EDEDEF 1.75, kropka „teraz”.
 */
export function LineChart({
  W,
  H,
  paths,
  yTicks = [],
  xTicks = [],
  now,
  ariaLabel,
  boxStyle,
  children,
}: {
  /** viewBox szerokość / wysokość (wysokość = też wysokość w px) */
  W: number;
  H: number;
  paths: ChartPath[];
  yTicks?: ChartTick[];
  xTicks?: ChartTick[];
  /** kropka „teraz”: pozycja w % */
  now?: { left: number | string; top: number | string; label?: string };
  ariaLabel: string;
  /** styl pudełka wykresu (np. margin: "0 8px 20px 70px") */
  boxStyle?: CSSProperties;
  children?: ReactNode;
}) {
  return (
    <div style={{ position: "relative", height: H, ...boxStyle }}>
      {yTicks.map((y, i) => (
        <span key={"y" + i} aria-hidden="true">
          <span
            className="mono"
            style={{ position: "absolute", right: "calc(100% + 10px)", transform: "translateY(-50%)", fontSize: 10.5, color: "#8A8A93", whiteSpace: "nowrap", top: pct(y.at) }}
          >
            {y.l}
          </span>
          <span style={{ position: "absolute", left: 0, right: 0, height: 1, background: "#1A1A1E", top: pct(y.at) }} />
        </span>
      ))}
      <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, overflow: "visible", display: "block" }} role="img" aria-label={ariaLabel}>
        {paths.map((p, i) => (
          <path key={i} d={p.d} fill={p.fill ?? "none"} stroke={p.stroke ?? "none"} strokeWidth={p.width} strokeDasharray={p.dash} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      {now && (
        <span
          title={now.label}
          aria-hidden="true"
          style={{ position: "absolute", width: 9, height: 9, borderRadius: "50%", background: "#EDEDEF", border: "2px solid #0A0A0B", transform: "translate(-50%,-50%)", left: pct(now.left), top: pct(now.top) }}
        />
      )}
      {xTicks.map((x, i) => (
        <span
          key={"x" + i}
          className="mono"
          aria-hidden="true"
          style={{ position: "absolute", top: "calc(100% + 6px)", transform: "translateX(-50%)", fontSize: 10.5, color: "#8A8A93", left: pct(x.at) }}
        >
          {x.l}
        </span>
      ))}
      {children}
    </div>
  );
}

/** Mały wykres trendu bez osi (alert: 300×48, linia #B4B4BC 1.5). */
export function Sparkline({ d, W = 300, H = 48, stroke = "#B4B4BC", width = 1.5, ariaLabel }: { d: string; W?: number; H?: number; stroke?: string; width?: number; ariaLabel: string }) {
  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={ariaLabel} style={{ display: "block" }}>
      <path d={d} fill="none" stroke={stroke} strokeWidth={width} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Legenda wykresu: linia ciągła (#EDEDEF) i przerywana (#6B6B73) jak w cc. */
export function ChartLegend({ a, b, style }: { a: ReactNode; b: ReactNode; style?: CSSProperties }) {
  return (
    <div className="row" style={{ gap: 14, marginLeft: "auto", fontSize: 11.5, color: "#A1A1AA", ...style }}>
      <span className="row" style={{ gap: 6 }}>
        <span aria-hidden="true" style={{ width: 16, height: 2, background: "#EDEDEF" }} />
        {a}
      </span>
      <span className="row" style={{ gap: 6 }}>
        <span aria-hidden="true" style={{ width: 16, height: 0, borderTop: "2px dashed #6B6B73" }} />
        {b}
      </span>
    </div>
  );
}
