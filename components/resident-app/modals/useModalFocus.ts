"use client";

import { useEffect, useRef, type RefObject } from "react";

// Wspólna obsługa klawiatury dla arkuszy modalnych (płatność, logowanie).
// Prototyp nie miał pułapki fokusu — bez niej Tab „ucieka” pod półprzezroczyste tło
// do przycisków arkusza obiektu, których użytkownik nie widzi.

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length > 0);
}

/**
 * Pułapka fokusu + Escape + powrót fokusu.
 * - `rootRef`: kontener całego modala (tło + arkusz) — Tab krąży tylko w nim.
 * - `onEscape`: zamknięcie (akcje same ignorują Escape w trakcie płacenia/wysyłania).
 * - Po zamknięciu wracamy do elementu, który miał fokus przed otwarciem (np. CTA "Kup bilet").
 */
export function useModalFocus(open: boolean, rootRef: RefObject<HTMLElement | null>, onEscape: () => void) {
  // Ref zamiast zależności efektu: nowa funkcja co render nie może restartować pułapki
  // (restart = utrata zapamiętanego elementu do przywrócenia fokusu).
  const escapeRef = useRef(onEscape);
  useEffect(() => {
    escapeRef.current = onEscape;
  }, [onEscape]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const onKey = (e: KeyboardEvent) => {
      const root = rootRef.current;
      if (!root) return;
      if (e.key === "Escape") {
        e.preventDefault();
        escapeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables(root);
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      // Fokus poza modalem (np. na body po zniknięciu przycisku) — wciągamy go z powrotem.
      if (!active || !root.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      // isConnected: element mógł zniknąć (np. zmiana ekranu) — wtedy nie ma dokąd wracać.
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open, rootRef]);
}
