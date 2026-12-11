"use client";
/**
 * Zachowanie powłoki PWA na iOS (ios-pwa-audit.md §3–4), montowane w ramce aplikacji mieszkańca:
 *  - visualViewport → `--sg-kb` na ramce: ile pikseli zasłania klawiatura (iOS nie zmniejsza
 *    layout viewportu, a `interactive-widget` ignoruje),
 *  - pasywny touchstart na dokumencie: bez niego Safari nie stosuje `:active` (ugięcie przycisku),
 *  - po focusout cofamy przesunięcie dokumentu, które Safari zostawia po schowaniu klawiatury,
 *  - w trybie standalone blokujemy `gesturestart` (pinch-zoom całej powłoki, którego nie da się
 *    cofnąć bez paska adresu). Mapa używa zdarzeń touch, nie gesture — jej zoom działa dalej.
 *    W karcie Safari zoom zostaje (dostępność).
 */
import { useEffect, type RefObject } from "react";

/** Mniejsze różnice to pasek QuickType / zaokrąglenia przy obrocie, nie klawiatura. */
const KB_MIN_PX = 60;

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
}

export function useStandaloneShell(frameRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = frameRef.current;
    if (!root) return;
    const vv = window.visualViewport;

    const noop = () => {};
    document.addEventListener("touchstart", noop, { passive: true });

    let raf = 0;
    let lastKb = -1;
    const measure = () => {
      raf = 0;
      if (!vv) return;
      // Przy pinch-zoomie visualViewport też maleje — to nie klawiatura.
      const zoomed = vv.scale > 1.01;
      const raw = window.innerHeight - vv.height - vv.offsetTop;
      const kb = !zoomed && raw > KB_MIN_PX ? Math.round(raw) : 0;
      if (kb === lastKb) return;
      lastKb = kb;
      // 0 → usuwamy wpis inline, żeby obowiązywała wartość z CSS (.sg-app, nadpisywalna w testach).
      if (kb > 0) root.style.setProperty("--sg-kb", `${kb}px`);
      else root.style.removeProperty("--sg-kb");
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    vv?.addEventListener("resize", schedule);
    vv?.addEventListener("scroll", schedule);
    measure();

    let unpanTimer: ReturnType<typeof setTimeout> | undefined;
    const unpan = () => {
      clearTimeout(unpanTimer);
      // 50 ms — gdy fokus przechodzi do kolejnego pola, nie szarpiemy widokiem między nimi.
      unpanTimer = setTimeout(() => {
        const el = document.activeElement;
        if (el instanceof HTMLElement && el.matches("input, textarea, select, [contenteditable]")) return;
        const se = document.scrollingElement;
        if (window.scrollY !== 0 || (se && se.scrollTop !== 0)) window.scrollTo(0, 0);
      }, 50);
    };
    document.addEventListener("focusout", unpan);

    const blockGesture = (e: Event) => e.preventDefault();
    const standalone = isStandalone();
    if (standalone) document.addEventListener("gesturestart", blockGesture, { passive: false });

    return () => {
      document.removeEventListener("touchstart", noop);
      vv?.removeEventListener("resize", schedule);
      vv?.removeEventListener("scroll", schedule);
      document.removeEventListener("focusout", unpan);
      if (standalone) document.removeEventListener("gesturestart", blockGesture);
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(unpanTimer);
      root.style.removeProperty("--sg-kb");
    };
  }, [frameRef]);
}
