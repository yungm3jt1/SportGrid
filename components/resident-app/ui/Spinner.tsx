"use client";

import { useEffect, useRef, type RefObject } from "react";
import { cn } from "../../ui/cn";
import { prefersReducedMotion } from "../map/camera";

// Trzy kręciołki z prototypu — różnią się rozmiarem, grubością i kolorem toru,
// bo każdy stoi na innym tle. Zawsze aria-hidden: stan ogłasza tekst obok (np. "Rezerwujemy").
const VARIANTS = {
  /** 18 px w białym przycisku CTA (zamówienie, płatność, wysyłanie kodu). */
  "on-light": "size-[18px] border-[2.5px] border-[rgba(9,9,11,0.2)] border-t-sg-canvas animate-[sg-spin_800ms_linear_infinite]",
  /** 16 px na ciemnym tle (sprawdzanie kodu SMS). */
  "on-dark": "size-[16px] border-[2px] border-sg-line-strong border-t-sg-text animate-[sg-spin_800ms_linear_infinite]",
  /** 44 px — oczekiwanie na bank. */
  large: "size-[44px] border-[3px] border-sg-line border-t-sg-text animate-[sg-spin_900ms_linear_infinite]",
} as const;

export type SpinnerVariant = keyof typeof VARIANTS;

/** Spokojne pulsowanie zamiast obrotu: 1,6 s, tylko przezroczystość. */
const ESSENTIAL_PULSE: Keyframe[] = [{ opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }];
const ESSENTIAL_PULSE_MS = 1600;

/**
 * Wskaźnik postępu przy ograniczonym ruchu. Wyłącznik w resident.css zatrzymuje wszystkie animacje CSS,
 * a zamrożony kręciołek wygląda jak zawieszona aplikacja. Ruch „niezbędny” (WCAG 2.3.3) zostaje,
 * ale łagodny: pulsowanie przezroczystości przez Web Animations API (wyłącznik CSS go nie dotyczy).
 */
export function useEssentialMotion(ref: RefObject<HTMLElement | null>, active = true): void {
  useEffect(() => {
    const el = ref.current;
    if (!active || !el || typeof el.animate !== "function" || !prefersReducedMotion()) return;
    const anim = el.animate(ESSENTIAL_PULSE, { duration: ESSENTIAL_PULSE_MS, iterations: Infinity, easing: "ease-in-out" });
    return () => anim.cancel();
  }, [ref, active]);
}

export function Spinner({ variant = "on-light", className }: { variant?: SpinnerVariant; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEssentialMotion(ref);
  return <span ref={ref} aria-hidden="true" className={cn("block shrink-0 rounded-full box-border", VARIANTS[variant], className)} />;
}
