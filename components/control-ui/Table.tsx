import type { CSSProperties, ReactNode } from "react";
import { ICONS, type IconKey } from "./routes";

/**
 * Tabela projektu (.t) w przewijanym poziomo pudełku (.scr) z minimalną szerokością z projektu
 * (560…1240 px) — strona nigdy nie przewija się poziomo na 375 px, przewija się tylko tabela.
 */
export function TableScroll({ minWidth, caption, children, style, boxStyle, label }: { minWidth?: number; caption?: ReactNode; children: ReactNode; style?: CSSProperties; boxStyle?: CSSProperties; label?: string }) {
  return (
    // tabindex: przewijany obszar musi być osiągalny z klawiatury (axe: scrollable-region-focusable)
    <div className="scr" style={boxStyle} tabIndex={0} role="region" aria-label={label ?? (typeof caption === "string" ? caption : "Tabela")}>
      <table className="t" style={{ minWidth, ...style }}>
        {caption && <caption className="sgc-sr">{caption}</caption>}
        {children}
      </table>
    </div>
  );
}

/** Nagłówek kolumny sortowanej (.thb) ze strzałką ↑/↓ i aria-sort. */
export function SortTh({
  label,
  active,
  dir,
  onSort,
  width,
  align = "left",
}: {
  label: string;
  active: boolean;
  /** 1 = rosnąco, -1 = malejąco */
  dir: 1 | -1;
  onSort: () => void;
  width?: string;
  align?: "left" | "right";
}) {
  return (
    <th scope="col" style={{ width, textAlign: align }} aria-sort={active ? (dir > 0 ? "ascending" : "descending") : "none"}>
      <button type="button" className="thb" onClick={onSort}>
        {label} {active ? (dir > 0 ? "↑" : "↓") : ""}
      </button>
    </th>
  );
}

/**
 * Komórka nagłówka wiersza (projekt: <th scope="row" style="text-align:left;font-weight:500;padding:8px 12px;border-bottom:1px solid #1A1A1E">).
 * Globalne `.t th` daje kolor #8A8A93/11.5px — zawartość (np. .rl) ustawia własny styl.
 */
export function RowTh({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <th scope="row" style={{ textAlign: "left", fontWeight: 500, padding: "8px 12px", borderBottom: "1px solid #1A1A1E", ...style }}>
      {children}
    </th>
  );
}

/** Ikona z zestawu nawigacji (16×16, stroke 1.6, viewBox 24). */
export function NavIcon({ name, stroke = "#8A8A93", size = 16, width = 1.6 }: { name: IconKey; stroke?: string; size?: number; width?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" style={{ stroke, flex: "none" }} aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}
