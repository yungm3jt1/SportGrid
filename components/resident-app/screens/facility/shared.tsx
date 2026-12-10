"use client";

import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { prefersReducedMotion } from "../../map/camera";
import type { Tone } from "../../state/selectors";

// Drobiazgi wspólne dla sekcji arkusza obiektu.

/** Id sekcji "Termin" — cel wierszy podsumowania i przewijania po błędzie (prototyp: href="#sg-termin"). */
export const TERM_ID = "sg-termin";

/**
 * Ton → klasa Tailwinda. Klasy muszą być wpisane w całości (nie sklejane z `text-sg-${tone}`),
 * bo Tailwind znajduje je statycznie w kodzie źródłowym.
 */
export const TONE_CLASS: Record<Tone, string> = {
  text: "text-sg-text",
  "text-2": "text-sg-text-2",
  warn: "text-sg-warn",
  muted: "text-sg-muted",
  error: "text-sg-error",
};

/** Nagłówek sekcji obiektu — jeden styl dla wszystkich (20 px / 700 / -0.02em). */
export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cn("m-0 text-[20px] font-[700] tracking-[-0.02em]", className)}>{children}</h2>;
}

/**
 * Płynne przewinięcie do sekcji "Termin" wewnątrz kontenera arkusza.
 * Nie zmieniamy `location.hash`: kotwica dopisałaby wpis do historii, a `popstate` w state/url.ts
 * zamienia „wstecz” przeglądarki na `back()` — użytkownik wyszedłby z obiektu zamiast wrócić w górę listy.
 */
export function scrollToTerm(): void {
  document.getElementById(TERM_ID)?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
}
