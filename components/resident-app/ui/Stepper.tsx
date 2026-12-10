"use client";

// Licznik osób z prototypu: dwa kwadraty 44×44 (#1F1F22, radius 8, 22 px) i liczba 20 px / 700 w polu 34 px.
// Minus to znak U+2212 („−”), nie łącznik — ma tę samą szerokość co „+”, więc oba przyciski wyglądają równo.
// Granice egzekwujemy (prototyp wyświetlał limit, ale go nie pilnował).

const MINUS = "−";

export interface StepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  lessLabel?: string;
  moreLabel?: string;
}

export function Stepper({ value, onChange, min = 1, max = 30, lessLabel = "Mniej osób", moreLabel = "Więcej osób" }: StepperProps) {
  const btn = "flex size-[44px] items-center justify-center rounded-[8px] border-0 bg-sg-surface-2 text-[22px] text-sg-text";
  return (
    <div className="flex items-center gap-[6px]">
      <button type="button" aria-label={lessLabel} onClick={() => onChange(Math.max(min, value - 1))} className={btn}>
        {MINUS}
      </button>
      {/* aria-live: zmiana liczby jest ogłaszana bez przenoszenia fokusu */}
      <span aria-live="polite" className="w-[34px] text-center text-[20px] font-[700]">
        {value}
      </span>
      <button type="button" aria-label={moreLabel} onClick={() => onChange(Math.min(max, value + 1))} className={btn}>
        +
      </button>
    </div>
  );
}
