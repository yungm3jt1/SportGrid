"use client";

import { useId, type ReactNode } from "react";
import { cn } from "../../ui/cn";
import { Icon } from "./Icon";

// Rozwijana sekcja z ekranu obiektu ("Godziny otwarcia", "Zasady obiektu"):
// nagłówek 56 px z linią na dole, tytuł 20 px / 700 / -0.02em, strzałka obraca się o 90° w 200 ms.
// Treść montujemy tylko po otwarciu, a jej wejście (sg-fade 220 ms) robi opakowanie w `children`
// — bo w prototypie raz jest to <div>, raz <ul>.

export interface AccordionProps {
  title: string;
  open: boolean;
  onToggle: () => void;
  /** Tekst po prawej przed strzałką, np. "Dziś do 21:00" (14 px, #A1A1AA). */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Accordion({ title, open, onToggle, aside, children, className }: AccordionProps) {
  const bodyId = useId();
  const chevron = (
    <span
      className={cn("flex transition-transform duration-[200ms] ease-[ease]", !aside && "text-sg-text-2")}
      style={{ transform: open ? "rotate(90deg)" : "rotate(0deg)" }}
    >
      <Icon name="chevron" />
    </span>
  );
  return (
    <div className={cn("flex flex-col", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
        className="flex h-[56px] items-center justify-between border-b border-sg-line bg-transparent p-0 text-left text-sg-text"
      >
        <span className="text-[20px] font-[700] tracking-[-0.02em]">{title}</span>
        {aside ? (
          <span className="flex items-center gap-[8px] text-[14px] text-sg-text-2">
            {aside}
            {chevron}
          </span>
        ) : (
          chevron
        )}
      </button>
      <div id={bodyId} hidden={!open}>
        {open ? children : null}
      </div>
    </div>
  );
}
