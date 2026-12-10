"use client";

import { useEffect, useRef } from "react";

import { ResidentProvider, useResident } from "./state/store";
import { ResidentMap } from "./map/ResidentMap";
import { Sheet } from "./sheet/Sheet";
import { LocateButton, TopBar } from "./sheet/TopBar";
import { PaySheet } from "./modals/PaySheet";
import { AuthSheet } from "./modals/AuthSheet";
import { Toast } from "./modals/Toast";
import { TicketView } from "./screens/TicketView";
import { Gate } from "./screens/Gate";
import { sheetLayout } from "./state/selectors";

/**
 * Aplikacja mieszkańca — cała w jednej stronie (/app), bo mapa ma żyć przez wszystkie ekrany:
 * zmiana ekranu to zmiana stanu (wysokość arkusza, kamera), a nie przeładowanie widoku.
 */
export function ResidentApp() {
  return (
    <ResidentProvider>
      <Frame />
    </ResidentProvider>
  );
}

/**
 * Rama telefonu: na 390×844 daje dokładnie prototyp, na desktopie wąska kolumna (max 430 px) na środku.
 * Kolejność dzieci = kolejność malowania (prototyp nie używa z-index), od spodu:
 * mapa → przyciemnienie → paski → arkusz → modale → bilet/furtka → toast.
 */
function Frame() {
  const { state } = useResident();
  // Pełny arkusz/nakładka całkowicie zasłania mapę — jej pinezki i płótno nie mogą wtedy łapać fokusu
  // ani być czytane (inaczej pierwszy Tab ląduje na niewidocznej pinezce pod biletem/furtką).
  const mapHidden = sheetLayout(state).full;

  // Zarządzanie fokusem przy zmianie ekranu: przycisk, który zmienił ekran (np. "Kup bilet", zakładka nawigacji),
  // zwykle znika razem ze starym widokiem i fokus spada na <body>. Wtedy przenosimy go na nagłówek nowego ekranu
  // (ostatni [data-sg-focus] w DOM — nakładki są po arkuszu), żeby czytnik ogłosił, gdzie jesteśmy,
  // a następny Tab startował z nowego widoku. Fokus, który przetrwał (np. pole wyszukiwania), zostawiamy.
  const frameRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body && active.isConnected) return;
      const targets = frameRef.current?.querySelectorAll<HTMLElement>("[data-sg-focus]");
      targets?.[targets.length - 1]?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [state.screen, state.reveal]);

  return (
    <div ref={frameRef} className="relative mx-auto h-dvh w-full max-w-[430px] overflow-hidden bg-sg-canvas font-sg text-sg-text">
      {/* Jedna, trwała instancja mapy — nigdy nie odmontowujemy jej przy zmianie ekranu (koszt WebGL). */}
      <div className="contents" inert={mapHidden} aria-hidden={mapHidden || undefined}>
        <ResidentMap />
      </div>

      {/* Przyciemnienie mapy pod wysokim arkuszem wyszukiwarki (0.6 tylko na search, 300 ms). */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-sg-canvas transition-opacity duration-[300ms] ease-[ease]"
        style={{ opacity: state.screen === "search" ? 0.6 : 0 }}
      />

      <TopBar />
      <LocateButton />
      <Sheet />

      {/* Modale same decydują o widoczności (stan pay.step / auth.step) — tu tylko kolejność warstw. */}
      <PaySheet />
      <AuthSheet />

      {/* Bilet i furtka to pełnoekranowe nakładki wjeżdżające z dołu (sg-up 420 ms) nad pełnym arkuszem. */}
      {state.screen === "ticket" && <TicketView />}
      {state.screen === "gate" && <Gate />}

      {/* Toast na samym końcu: w prototypie leżał pod biletem/furtką i bywał niewidoczny (poprawka). */}
      <Toast />
    </div>
  );
}
