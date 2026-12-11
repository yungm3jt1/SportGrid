import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import { cx } from "./sx";

/** Panel projektu (.card). `as="section"` daje landmark z nagłówkiem. */
export function Card({ as: Tag = "div", className, ...rest }: HTMLAttributes<HTMLElement> & { as?: "div" | "section" | "article" | "aside" }) {
  return <Tag className={cx("card", className)} {...rest} />;
}

/**
 * Nagłówek karty (.ch): tytuł .ct (+ opcjonalny licznik .cnt / opis .dim) po lewej, akcje po prawej.
 * `titleAs` = poziom nagłówka (domyślnie h2 — dostępna struktura, wygląd .ct bez zmian).
 */
export function CardHead({
  title,
  count,
  sub,
  subBelow,
  right,
  titleAs: H = "h2",
  style,
  id,
}: {
  title: ReactNode;
  /** licznik w stylu .cnt obok tytułu (np. „7 z 7”) */
  count?: ReactNode;
  /** dopisek .dim 12px obok tytułu (np. „Lublin · schemat poglądowy”) */
  sub?: ReactNode;
  /** dopisek .dim 11.5px POD tytułem (np. „Wykryte automatycznie z telemetrii…”) */
  subBelow?: ReactNode;
  right?: ReactNode;
  titleAs?: "h2" | "h3" | "span";
  style?: CSSProperties;
  id?: string;
}) {
  const t = (
    <H className="ct" id={id} style={{ margin: 0 }}>
      {title}
    </H>
  );
  return (
    <div className="ch" style={style}>
      {subBelow ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0 }}>
          {t}
          <span className="dim" style={{ fontSize: 11.5 }}>
            {subBelow}
          </span>
        </div>
      ) : count !== undefined || sub ? (
        <div className="row" style={{ gap: 10 }}>
          {t}
          {count !== undefined && <span className="cnt">{count}</span>}
          {sub && (
            <span className="dim" style={{ fontSize: 12 }}>
              {sub}
            </span>
          )}
        </div>
      ) : (
        t
      )}
      {right}
    </div>
  );
}

/** Wiersz klucz–wartość (.kvl): etykieta .mut, wartość .mono (domyślnie). */
export function Kvl({ label, value, mono = true, valueStyle }: { label: ReactNode; value: ReactNode; mono?: boolean; valueStyle?: CSSProperties }) {
  return (
    <div className="kvl">
      <span className="mut">{label}</span>
      <span className={mono ? "mono" : undefined} style={valueStyle}>
        {value}
      </span>
    </div>
  );
}

/** Pusty stan w karcie/tabeli (projekt: padding:24px;text-align:center;color:#8A8A93). */
export function Empty({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div style={{ padding: 24, textAlign: "center", color: "#8A8A93", ...style }}>{children}</div>;
}
