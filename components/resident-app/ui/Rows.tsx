"use client";

import type { CSSProperties, ReactNode } from "react";
import { cn } from "../../ui/cn";
import { Icon } from "./Icon";

// Wiersze list z prototypu. Wszystkie mają cienką linię #262629 — raz na dole, raz na górze,
// zależnie od ekranu, więc to parametr, a nie stała.

type Border = "top" | "bottom" | "none";

const BORDER: Record<Border, string> = {
  top: "border-t border-sg-line",
  bottom: "border-b border-sg-line",
  none: "",
};

/* ------------------------------------------------------------------ */

export interface KVRowProps {
  label: ReactNode;
  value: ReactNode;
  /** 48 — podsumowanie obiektu i potwierdzenie; 46 — "Na miejscu"; 42 — godziny otwarcia. */
  height?: 42 | 46 | 48;
  border?: Border;
  /** Klasy wartości; domyślnie 600 jak w podsumowaniu. "Na miejscu": "Tak" 600, reszta #A1A1AA. */
  valueClassName?: string;
  /** Klasy etykiety; domyślnie #A1A1AA. */
  labelClassName?: string;
  /** Np. animacja wejścia z opóźnieniem zależnym od indeksu (ekran potwierdzenia). */
  style?: CSSProperties;
  /**
   * Cały wiersz jako odnośnik (podsumowanie obiektu → #sg-termin). Prototyp zagnieżdżał <dt>/<dd> w <a>
   * (niepoprawny HTML); tu link jest przezroczystą warstwą nad wierszem, a <dt>/<dd> zostają dziećmi <div>.
   */
  href?: string;
  className?: string;
}

/** Wiersz klucz–wartość. Użyj wewnątrz <dl> (renderuje <div><dt/><dd/></div>). */
export function KVRow({
  label,
  value,
  height = 48,
  border = "bottom",
  valueClassName = "font-[600]",
  labelClassName = "text-sg-text-2",
  style,
  href,
  className,
}: KVRowProps) {
  return (
    <div
      className={cn(
        // box-content: w prototypie to <a>/<div> (content-box), więc 48 px + 1 px linii = 49 px.
        // Preflight Tailwinda (border-box) zjadał ten piksel i wiersze "wjeżdżały" po 1 px.
        "box-content flex items-center justify-between text-[15px]",
        height === 48 ? "h-[48px]" : height === 46 ? "h-[46px]" : "h-[42px]",
        BORDER[border],
        href && "relative",
        className,
      )}
      style={style}
    >
      <dt className={labelClassName}>{label}</dt>
      <dd className={cn("m-0", valueClassName)}>{value}</dd>
      {href && (
        <a href={href} className="absolute inset-0">
          <span className="sr-only">
            {label}: {value}
          </span>
        </a>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

export interface ListRowProps {
  title: ReactNode;
  meta?: ReactNode;
  /** Tekst po prawej, np. "Kod QR" / "Furtka" (13 px, #A1A1AA). */
  right?: ReactNode;
  /** Strzałka po prawej (podpowiedzi wyszukiwarki). */
  chevron?: boolean;
  border?: Border;
  onClick?: () => void;
  /** 64 — podpowiedzi i nadchodzące bilety; 56 — historia (wiersz nieklikalny). */
  height?: 56 | 64;
  /** Tytuł: 16/600 (domyślnie) albo "muted" 15/500 #A1A1AA (historia). */
  tone?: "default" | "muted";
  className?: string;
}

/** Wiersz listy z tytułem i opisem. Z `onClick` jest przyciskiem, bez — zwykłym <div>. */
export function ListRow({
  title,
  meta,
  right,
  chevron = false,
  border = "bottom",
  onClick,
  height = 64,
  tone = "default",
  className,
}: ListRowProps) {
  const body = (
    <>
      <span className="flex grow flex-col gap-[3px]">
        <span className={tone === "muted" ? "text-[15px] font-[500] text-sg-text-2" : "text-[16px] font-[600]"}>{title}</span>
        {meta != null && <span className="text-[13px] text-sg-text-2">{meta}</span>}
      </span>
      {right != null && <span className="text-[13px] text-sg-text-2">{right}</span>}
      {chevron && (
        <span className="flex text-sg-text-2">
          <Icon name="chevron" />
        </span>
      )}
    </>
  );
  const base = cn(
    "flex shrink-0 items-center gap-[12px] text-left text-sg-text",
    height === 64 ? "h-[64px]" : "h-[56px]",
    BORDER[border],
    className,
  );
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(base, "bg-transparent p-0")}>
      {body}
    </button>
  ) : (
    // Jak wyżej: <div> w prototypie liczy linię poza wysokością (content-box); <button> ma border-box z UA.
    <div className={cn(base, "box-content")}>{body}</div>
  );
}

/* ------------------------------------------------------------------ */

export interface NavRowProps {
  label: ReactNode;
  /** Tekst przed strzałką, np. "BLIK" przy "Metody płatności" (14 px, #A1A1AA). */
  aside?: ReactNode;
  onClick?: () => void;
  /** "danger" — "Wyloguj się" (#FF8A7A, bez strzałki). */
  tone?: "default" | "danger";
  disabled?: boolean;
  className?: string;
}

/** Wiersz menu profilu: 56 px, linia na górze, 16 px / 500, strzałka po prawej. */
export function NavRow({ label, aside, onClick, tone = "default", disabled, className }: NavRowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "h-[56px] border-t border-sg-line bg-transparent p-0 text-left text-[16px] font-[500]",
        tone === "danger" ? "text-sg-error" : "flex items-center justify-between text-sg-text",
        className,
      )}
    >
      {label}
      {tone !== "danger" &&
        (aside != null ? (
          <span className="flex items-center gap-[8px] text-[14px] text-sg-text-2">
            {aside}
            <Icon name="chevron" />
          </span>
        ) : (
          <span className="flex text-sg-text-2">
            <Icon name="chevron" />
          </span>
        ))}
    </button>
  );
}
