"use client";

import { useCallback, useEffect, useRef, type ReactNode } from "react";

import { useStandaloneShell } from "@/components/pwa/useStandaloneShell";
import { ResidentProvider, useResident } from "./state/store";
import { ResidentMap } from "./map/ResidentMap";
import type { PinData } from "./map/Pins";
import { Sheet } from "./sheet/Sheet";
import { LocateButton, TopBar } from "./sheet/TopBar";
import { PaySheet } from "./modals/PaySheet";
import { AuthSheet } from "./modals/AuthSheet";
import { Toast } from "./modals/Toast";
import { TicketView } from "./screens/TicketView";
import { Gate } from "./screens/Gate";
import { mapPins, sheetLayout } from "./state/selectors";
import { SLIDE_DOWN, useExitAnimation, usePresence } from "./ui/usePresence";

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

/** Bilet i furtka wyjeżdżają w dół w 280 ms (odwrotność wjazdu sg-up 420 ms, szybciej — to zamknięcie). */
const OVERLAY_EXIT_MS = 280;

/**
 * Ta sama tablica pinezek, dopóki nic widocznego się nie zmieniło. Mapa jest w memo — nowa tablica
 * przy każdym znaku w wyszukiwarce przerysowałaby mapę i markery bez potrzeby.
 */
function useStablePins(pins: PinData[]): PinData[] {
  const ref = useRef<{ key: string; pins: PinData[] } | null>(null);
  const key = JSON.stringify(pins);
  if (!ref.current || ref.current.key !== key) ref.current = { key, pins };
  return ref.current.pins;
}

/**
 * Rama telefonu: na 390×844 daje dokładnie prototyp, na desktopie wąska kolumna (max 430 px) na środku.
 * `sg-frame` (styles/resident.css) = position: fixed na całym layout viewporcie — w trybie standalone
 * 100dvh bywa krótsze o pasek statusu po wznowieniu, a ramka relative „jeździ” z klawiaturą.
 * Kolejność dzieci = kolejność malowania (prototyp nie używa z-index), od spodu:
 * mapa → przyciemnienie → paski → arkusz → modale → bilet/furtka → toast.
 */
function Frame() {
  const { state, actions, data } = useResident();
  // Pełny arkusz/nakładka całkowicie zasłania mapę — jej pinezki i płótno nie mogą wtedy łapać fokusu
  // ani być czytane (inaczej pierwszy Tab ląduje na niewidocznej pinezce pod biletem/furtką).
  const mapHidden = sheetLayout(state).full;

  const frameRef = useRef<HTMLDivElement>(null);
  // Powłoka iOS (grupa C): klawiatura → --sg-kb, :active na dotyku, cofanie przesunięcia po klawiaturze.
  useStandaloneShell(frameRef);

  // Wyjazd biletu/furtki: nakładka zostaje na 280 ms, już `inert` (fokus i czytnik widzą stan po zamknięciu).
  const ticket = usePresence(state.screen === "ticket", OVERLAY_EXIT_MS);
  const gate = usePresence(state.screen === "gate", OVERLAY_EXIT_MS);

  // Zarządzanie fokusem przy zmianie ekranu: przycisk, który zmienił ekran (np. "Kup bilet", zakładka nawigacji),
  // zwykle znika razem ze starym widokiem i fokus spada na <body>. Wtedy przenosimy go na nagłówek nowego ekranu
  // (ostatni [data-sg-focus] w DOM — nakładki są po arkuszu), żeby czytnik ogłosił, gdzie jesteśmy,
  // a następny Tab startował z nowego widoku. Fokus, który przetrwał (np. pole wyszukiwania), zostawiamy.
  // Elementy w wyjeżdżającej (inert) nakładce się nie liczą; po końcu wyjazdu sprawdzamy jeszcze raz.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body && active.isConnected && !active.closest("[inert]")) return;
      const targets = Array.from(frameRef.current?.querySelectorAll<HTMLElement>("[data-sg-focus]") ?? []).filter(
        (el) => !el.closest("[inert]"),
      );
      targets[targets.length - 1]?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [state.screen, state.reveal, ticket.mounted, gate.mounted]);

  // Mapa dostaje tylko to, co rysuje — bez całego stanu (patrz ResidentMap: memo).
  const pins = useStablePins(mapPins(state, data));
  const onOpenFacility = useCallback((id: string) => actions.openFacility(id, "home"), [actions]);
  const onSelectResult = useCallback((id: string) => actions.selectResult(id), [actions]);

  return (
    <div
      ref={frameRef}
      // Klasy Tailwinda powtarzają .sg-frame — ramka trzyma kształt także wtedy, gdy arkusz stylów PWA się nie wczyta.
      className="sg-frame fixed inset-0 mx-auto w-full max-w-[430px] overflow-hidden bg-sg-canvas font-sg text-sg-text"
    >
      {/* Jedna, trwała instancja mapy — nigdy nie odmontowujemy jej przy zmianie ekranu (koszt WebGL). */}
      <div className="contents" inert={mapHidden} aria-hidden={mapHidden || undefined}>
        <ResidentMap
          pins={pins}
          screen={state.screen}
          resultsExpanded={state.resultsExpanded}
          ping={state.ping}
          routeNonce={state.routeNonce}
          covered={mapHidden}
          onOpenFacility={onOpenFacility}
          onSelectResult={onSelectResult}
        />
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
      {ticket.mounted && (
        <Overlay closing={ticket.closing}>
          <TicketView />
        </Overlay>
      )}
      {gate.mounted && (
        <Overlay closing={gate.closing}>
          <Gate />
        </Overlay>
      )}

      {/* Toast na samym końcu: w prototypie leżał pod biletem/furtką i bywał niewidoczny (poprawka). */}
      <Toast />
    </div>
  );
}

/** Otoczka nakładki: przy zamykaniu `inert` + wyjazd w dół; pod spodem stoi już pełny arkusz, więc nic nie prześwituje. */
function Overlay({ closing, children }: { closing: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitAnimation(ref, closing, SLIDE_DOWN, { duration: OVERLAY_EXIT_MS });
  return (
    <div
      ref={ref}
      inert={closing}
      aria-hidden={closing || undefined}
      className={closing ? "pointer-events-none absolute inset-0" : "absolute inset-0"}
    >
      {children}
    </div>
  );
}
