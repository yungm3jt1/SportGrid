"use client";

import { cn } from "../../ui/cn";

// Przełącznik dwóch opcji z prototypu ("Bilet wstępu | Na wyłączność", "60 min · 12 zł | 90 min · 18 zł"):
// tło #151517, padding 4, odstęp 4; aktywna opcja #2E2E33 / #F5F5F5, nieaktywna przezroczysta / #A1A1AA.
// Każda opcja to przycisk z aria-pressed — tak jak w prototypie (czytnik ogłasza „wciśnięty”).

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: string;
}

export interface SegmentedProps<T extends string | number> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Opis grupy dla czytników ekranu (prototyp go nie ma — dodajemy dla dostępności). */
  ariaLabel?: string;
  className?: string;
}

export function Segmented<T extends string | number>({ options, value, onChange, ariaLabel, className }: SegmentedProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "grid grid-cols-[repeat(2,minmax(0,1fr))] gap-[4px] rounded-[8px] bg-sg-surface p-[4px]",
        className,
      )}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "h-[42px] rounded-[6px] border-0 text-[14px] font-[600]",
              on ? "bg-sg-seg text-sg-text" : "bg-transparent text-sg-text-2",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
