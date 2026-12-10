"use client";

import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../ui/cn";

// Chipy wyboru z prototypu: włączony = biały (#F5F5F5 / #09090B), wyłączony = #1F1F22 / #F5F5F5.
// Wysokości z prototypu:
//   40 — szybkie aktywności na home ("Pływanie", "Piłka nożna"…), padding 0 14, bez zawijania
//   44 — dni i godziny (rozciągnięte flex 1 1 0)
//   52 — siatka aktywności w wyszukiwarce (przejście kolorów 160 ms)
//   58 — godziny basenu z liczbą miejsc (dwa wiersze, użyj `children`)

export type ChipSize = 40 | 44 | 52 | 58;

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-pressed"> {
  /** Stan wyboru. `undefined` = zwykły przycisk (bez aria-pressed), np. szybkie aktywności na home. */
  on?: boolean;
  size?: ChipSize;
  /** Rozciągnij równo z sąsiadami (flex: 1 1 0) — rząd dni/godzin. */
  fill?: boolean;
}

const SIZE: Record<ChipSize, string> = {
  // 40 px wizualnie (prototyp), pole dotyku 44 px dzięki pseudo-elementowi 2 px nad i pod chipem.
  40: "relative h-[40px] px-[14px] whitespace-nowrap shrink-0 before:absolute before:inset-x-0 before:-inset-y-[2px] before:content-['']",
  44: "h-[44px]",
  52: "h-[52px]",
  58: "h-[58px] flex flex-col items-center justify-center gap-[3px]",
};

export function Chip({ on, size = 44, fill = false, className, children, type = "button", ...rest }: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={on}
      className={cn(
        "rounded-[8px] border-0 text-[14px] font-[600]",
        SIZE[size],
        fill && "flex-[1_1_0]",
        on ? "bg-sg-text text-sg-canvas" : "bg-sg-surface-2 text-sg-text",
        // Siatka aktywności ma w prototypie własne, wolniejsze przejście kolorów (160 ms);
        // dokładamy transform 120 ms, żeby ugięcie przy naciśnięciu nie „skakało”.
        size === 52 && "transition-[transform,background,color] duration-[120ms,160ms,160ms] ease-[ease]",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
