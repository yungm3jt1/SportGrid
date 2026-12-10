"use client";

import { addDaysYmd, formatYmd } from "@/lib/client";
import { Segmented } from "../ui/Field";

/** Wybór dnia: dziś + kolejne dni (według zegara serwera). */
export function DayPicker({ today, value, onChange, days = 7 }: { today: string; value: string; onChange: (ymd: string) => void; days?: number }) {
  const options = Array.from({ length: days }, (_, i) => {
    const ymd = addDaysYmd(today, i);
    return { value: ymd, label: i === 0 ? "Dziś" : i === 1 ? "Jutro" : formatYmd(ymd) };
  });
  return <Segmented label="Dzień" value={value} onChange={onChange} options={options} />;
}

/** Krokowy wybór liczby osób (duże cele dotykowe, klawiatura). */
export function PartySizeStepper({ value, onChange, max = 30 }: { value: number; onChange: (n: number) => void; max?: number }) {
  const set = (n: number) => onChange(Math.min(max, Math.max(1, n)));
  return (
    <div>
      <label htmlFor="party-size" className="mb-1.5 block text-sm font-medium">
        Liczba osób
      </label>
      <div className="inline-flex items-center rounded-md border border-line-strong bg-surface">
        <button type="button" onClick={() => set(value - 1)} disabled={value <= 1} aria-label="Mniej osób" className="grid size-10 place-items-center text-lg disabled:text-ink-subtle">
          −
        </button>
        <input
          id="party-size"
          type="number"
          inputMode="numeric"
          min={1}
          max={max}
          value={value}
          onChange={(e) => set(Number(e.target.value) || 1)}
          className="h-10 w-14 border-x border-line text-center tabular [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        <button type="button" onClick={() => set(value + 1)} disabled={value >= max} aria-label="Więcej osób" className="grid size-10 place-items-center text-lg disabled:text-ink-subtle">
          +
        </button>
      </div>
    </div>
  );
}
