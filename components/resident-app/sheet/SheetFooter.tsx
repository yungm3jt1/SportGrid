"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

// Stopka arkusza (dolna nawigacja, CTA, stopka obiektu) żyje POZA przesuwaną warstwą arkusza.
// Warstwa jedzie transformem w dół/górę, a stopka ma stać przy dolnej krawędzi ekranu przez całe
// przejście — jak w prototypie, gdzie arkusz zmieniał wysokość, a stopka była przyklejona do dołu.
// Ekrany renderują stopkę przez portal do slotu, który Sheet kładzie nad warstwą.

export const SheetFooterSlot = createContext<HTMLElement | null>(null);

/**
 * Portal do slotu stopki. `className` niesie animację wejścia ekranu (np. sg-fade 260 ms) —
 * w portalu stopka nie dziedziczy animacji z korzenia ekranu, a ma pojawiać się razem z nim.
 */
export function SheetFooter({ children, className }: { children: ReactNode; className?: string }) {
  const slot = useContext(SheetFooterSlot);
  if (!slot) return null;
  return createPortal(<div className={className}>{children}</div>, slot);
}
