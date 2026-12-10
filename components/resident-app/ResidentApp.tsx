"use client";

import { ResidentProvider, useResident } from "./state/store";
import { ResidentMap } from "./map/ResidentMap";
import { Sheet } from "./sheet/Sheet";
import { LocateButton, TopBar } from "./sheet/TopBar";
import { PaySheet } from "./modals/PaySheet";
import { AuthSheet } from "./modals/AuthSheet";
import { Toast } from "./modals/Toast";
import { TicketView } from "./screens/TicketView";
import { Gate } from "./screens/Gate";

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
  return (
    <div className="relative mx-auto h-dvh w-full max-w-[430px] overflow-hidden bg-sg-canvas font-sg text-sg-text">
      {/* Jedna, trwała instancja mapy — nigdy nie odmontowujemy jej przy zmianie ekranu (koszt WebGL). */}
      <ResidentMap />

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
