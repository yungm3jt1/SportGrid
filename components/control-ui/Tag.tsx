import type { CSSProperties, ReactNode } from "react";
import { dotS } from "@/lib/demo/control/format";
import { cx, sx } from "./sx";

export type TagKind = "measured" | "estimated" | "forecast" | "plain";
const TAG: Record<TagKind, [string, string]> = {
  measured: ["tm", "Zmierzone"],
  estimated: ["te", "Szac."],
  forecast: ["tp", "Prognoza"],
  plain: ["", ""],
};

/**
 * Plakietka rodzaju wartości (.tag): Zmierzone (zielona), Szac. (bursztynowa), Prognoza / demo (niebieska przerywana).
 * Tekst domyślny z projektu; `children` nadpisuje.
 */
export function Tag({ kind = "plain", children, style, className }: { kind?: TagKind; children?: ReactNode; style?: CSSProperties; className?: string }) {
  const [cls, label] = TAG[kind];
  return (
    <span className={cx("tag", cls, className)} style={style}>
      {children ?? label}
    </span>
  );
}

/** Etykieta „Dane demonstracyjne” (wymóg: dane demo zawsze widocznie oznaczone). */
export function DemoTag({ children = "Dane demonstracyjne", style }: { children?: ReactNode; style?: CSSProperties }) {
  return (
    <span className="tag tp" style={style}>
      {children}
    </span>
  );
}

/** Chip statusu (.chip) — `css` to string stylu z projektu (np. o.stS). */
export function Chip({ children, css, style, className }: { children: ReactNode; css?: string; style?: CSSProperties; className?: string }) {
  return (
    <span className={cx("chip", className)} style={{ ...(css ? sx(css) : null), ...style }}>
      {children}
    </span>
  );
}

/** Kropka 8 px (.dot). `css` = string stylu (np. 'background:#46C28E'), `color` = skrót dla tła. */
export function Dot({ css, color, style }: { css?: string; color?: string; style?: CSSProperties }) {
  return <span className="dot" aria-hidden="true" style={{ ...(css ? sx(css) : null), ...(color ? { background: color } : null), ...style }} />;
}

/** Kropka statusu obiektu wg dotS(st): zamknięty = kwadrat, offline = przerywana, setup = pusta. */
export function StatusDot({ st, style }: { st: string; style?: CSSProperties }) {
  return <Dot css={dotS(st)} style={style} />;
}

/** Kropka + etykieta (np. status obiektu w tabeli: .row gap:7px). */
export function StatusLabel({ st, label, gap = 7 }: { st: string; label: ReactNode; gap?: number }) {
  return (
    <span className="row" style={{ gap }}>
      <StatusDot st={st} />
      {label}
    </span>
  );
}
