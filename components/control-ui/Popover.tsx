"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import { cx } from "./sx";

/**
 * Zamykanie kliknięciem poza elementem i klawiszem Escape (poprawka: prototyp nie zamykał popoverów).
 * `ref` = kontener obejmujący wyzwalacz i panel. Po Escape fokus wraca do `returnFocus`.
 */
export function useDismiss(open: boolean, ref: RefObject<HTMLElement | null>, onClose: () => void, returnFocus?: RefObject<HTMLElement | null>) {
  const cb = useRef(onClose);
  useEffect(() => {
    cb.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent | TouchEvent) => {
      const el = ref.current;
      if (el && e.target instanceof Node && !el.contains(e.target)) cb.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        cb.current();
        returnFocus?.current?.focus();
      }
    };
    document.addEventListener("mousedown", down);
    document.addEventListener("touchstart", down, { passive: true });
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("touchstart", down);
      document.removeEventListener("keydown", key);
    };
  }, [open, ref, returnFocus]);
}

/** Panel rozwijany projektu (.card + cień 0 12px 32px rgba(0,0,0,.5)); szerokość ograniczona do ekranu. */
export function PopCard({ id, children, style, className, label }: { id?: string; children: ReactNode; style?: CSSProperties; className?: string; label?: string }) {
  return (
    <div id={id} className={cx("card sgc-pop", className)} role={label ? "region" : undefined} aria-label={label} style={{ position: "absolute", zIndex: 40, boxShadow: "0 12px 32px rgba(0,0,0,.5)", ...style }}>
      {children}
    </div>
  );
}
