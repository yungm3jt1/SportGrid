"use client";

import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { prefersReducedMotion } from "../map/camera";

// Wyjścia nakładek (płatność, logowanie, bilet, furtka). Prototyp znał tylko wejścia (sg-up, sg-in),
// a zamknięcie było twardym cięciem. Tu element zostaje w DOM jeszcze na czas krótkiej animacji wyjścia
// (220–280 ms, krzywa „ease-in” — przyspiesza w dół, jak natywne arkusze). W trakcie wyjścia nakładka
// jest `inert` i ukryta przed czytnikiem — fokus i testy widzą już stan po zamknięciu.
// Ograniczony ruch: czas 0 → natychmiastowe odmontowanie, jak dotąd.

/** Wyjście arkusza/nakładki w dół: przyspieszanie (odwrotność krzywej wejścia). */
export const EXIT_EASE = "cubic-bezier(0.4, 0, 1, 1)";
export const SLIDE_DOWN: Keyframe[] = [{ transform: "translateY(100%)" }];
export const FADE_OUT: Keyframe[] = [{ opacity: 0 }];

/**
 * `mounted` = renderuj; `closing` = już zamknięte w stanie, trwa animacja wyjścia.
 * Otwarcie jest natychmiastowe (wejście animuje CSS), zamknięcie trzyma element przez `ms`.
 */
export function usePresence(open: boolean, ms: number): { mounted: boolean; closing: boolean } {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const dur = prefersReducedMotion() ? 0 : ms;
    if (dur === 0) {
      setMounted(false);
      return;
    }
    const t = setTimeout(() => setMounted(false), dur);
    return () => clearTimeout(t);
  }, [open, ms]);
  return { mounted: open || mounted, closing: !open && mounted };
}

/**
 * Animacja wyjścia przez Web Animations API (bez nowych @keyframes w CSS i bez walki z animacją wejścia:
 * animacja ze skryptu ma pierwszeństwo przed animacją CSS). Jedna klatka kluczowa = start z bieżącej
 * wartości, więc zamknięcie w połowie wjazdu nie skacze. `fill: forwards` trzyma stan do odmontowania.
 */
export function useExitAnimation(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  keyframes: Keyframe[],
  options: { duration: number; easing?: string },
): void {
  const { duration, easing = EXIT_EASE } = options;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el || typeof el.animate !== "function" || prefersReducedMotion()) return;
    const anim = el.animate(keyframes, { duration, easing, fill: "forwards" });
    return () => anim.cancel();
  }, [ref, active, keyframes, duration, easing]);
}
