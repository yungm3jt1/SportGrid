"use client";

import { useResident } from "../state/store";

/**
 * Krótki komunikat u góry ("Zalogowano", "Wylogowano"…). Czas życia (2300 ms) pilnuje store;
 * tu tylko animacja sg-toast 2200 ms.
 *
 * Region aria-live jest ZAWSZE w DOM (pusty, gdy brak toastu): czytniki ekranu ogłaszają
 * zmiany w istniejącym regionie, a region wstawiony razem z treścią bywa pomijany.
 * Nie przechwytuje dotyku (pointer-events: none), więc nie blokuje niczego pod spodem.
 */
export function Toast() {
  const { state } = useResident();
  const toast = state.toast;

  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="pointer-events-none absolute inset-0">
      {toast && (
        // key = id: ten sam tekst pokazany drugi raz to nowy element, więc animacja startuje od zera.
        // Statyczne translateX(-50%) centruje też przy prefers-reduced-motion (prototyp centrował
        // wyłącznie w keyframes); w trakcie animacji transform z keyframes je zastępuje.
        <div
          key={toast.id}
          className="absolute top-[var(--sg-top,56px)] left-1/2 flex h-[40px] items-center rounded-[8px] bg-sg-text px-[16px] text-[14px] font-[600] whitespace-nowrap text-sg-canvas shadow-[0_8px_28px_rgba(0,0,0,0.6)] [transform:translateX(-50%)] animate-[sg-toast_2200ms_ease_both]"
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
