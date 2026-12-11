"use client";

import { useCallback, useLayoutEffect, useRef, useState, type TransitionEvent } from "react";
import { useResident } from "../state/store";
import type { ResidentState } from "../state/types";
import { SHEET_HEIGHTS, sheetLayout } from "../state/selectors";
import { prefersReducedMotion } from "../map/camera";
import { Home } from "../screens/Home";
import { Search } from "../screens/Search";
import { Results } from "../screens/Results";
import { Confirmed } from "../screens/Confirmed";
import { Tickets } from "../screens/Tickets";
import { Profile } from "../screens/Profile";
import { Facility } from "../screens/facility/Facility";
import { sheetHeightCss, sheetHeightKey, sheetTransformCss } from "./geometry";
import { SheetFooterSlot } from "./SheetFooter";
import { useSheetDrag } from "./useSheetDrag";

// Dolny arkusz — jeden element, który zmienia wysokość między ekranami zamiast podmieniać widoki.
// Dzięki temu mapa pod spodem zostaje na miejscu, a przejście wygląda jak „podciąganie” karty.
// Wysokości z prototypu (ekran 390×844):
//   home 186 · search 724 · results 396 (rozwinięty 520) · facility przed odsłonięciem 96
//   pełny (facility po 560 ms, confirmed, tickets, profile, ticket, gate) = 100% ramy, bez zaokrągleń.
//
// Ruch bez przeliczania układu: warstwa ma zawsze pełną wysokość ramy i jedzie transformem
// translateY(100% − h) (480 ms, krzywa arkusza). W spoczynku górna krawędź stoi dokładnie tam, gdzie
// przy animowanej wysokości z prototypu. Tło, cień i promień są na osobnej warstwie-dziecku
// (przejście promienia maluje tylko ją), a stopki ekranów siedzą w slocie poza warstwą (SheetFooter).

// Jedno źródło wysokości: selektor w state/selectors.ts (z niego liczy też kamera mapy padding dolny),
// tu tylko re-eksport, żeby ekrany mogły importować z "sheet/Sheet" jak dotąd.
export { SHEET_HEIGHTS, sheetLayout } from "../state/selectors";

/** Punkty przyciągania listy wyników (zwinięta / rozwinięta). */
const RESULTS_SNAPS = [SHEET_HEIGHTS.results, SHEET_HEIGHTS.resultsExpanded] as const;
/** Asekuracja, gdy `transitionend` nie przyjdzie (transform się nie zmienił, karta w tle). */
const SETTLE_FALLBACK_MS = 700;

/** Treść arkusza dla bieżącego ekranu. Bilet i furtka to osobne nakładki (ResidentApp), nie treść arkusza. */
function SheetContent({ state }: { state: ResidentState }) {
  switch (state.screen) {
    case "home":
      return <Home />;
    case "search":
      return <Search />;
    case "results":
      return <Results />;
    case "facility":
      // Faza 1 (96 px): pusty pasek, kamera przelatuje i rysuje trasę; treść obiektu dopiero w fazie 2.
      return state.reveal ? <Facility /> : null;
    case "confirmed":
      return <Confirmed />;
    case "tickets":
      return <Tickets />;
    case "profile":
      return <Profile />;
    case "ticket":
    case "gate":
      return null;
  }
}

export function Sheet() {
  const { state, actions } = useResident();
  const layout = sheetLayout(state);
  const isResults = state.screen === "results";
  const target = sheetHeightCss(layout.height);

  const layerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);

  // Wysokość treści: przy wzroście od razu docelowa (odsłania się razem z warstwą), przy spadku
  // zostaje stara aż do końca przejścia — nadmiar chowa się pod stopką i poza ekranem, więc nic
  // nie przelicza się w trakcie ruchu, a jedno przeliczenie wypada po animacji. max() w CSS robi oba
  // przypadki naraz (wartości mają var() i %, więc porównanie musi zrobić przeglądarka).
  const [body, setBody] = useState(target);
  const targetRef = useRef(target);
  targetRef.current = target;

  const settle = useCallback(() => {
    const t = targetRef.current;
    setBody(t);
    // Gest mógł nadpisać wysokość treści bez zmiany stanu — przywracamy ją bezpośrednio.
    if (bodyRef.current) bodyRef.current.style.height = t;
    if (layerRef.current) layerRef.current.style.transitionDuration = "";
  }, []);

  useLayoutEffect(() => {
    if (prefersReducedMotion()) {
      // Bez przejścia `transitionend` nie przyjdzie — od razu stan końcowy.
      settle();
      return;
    }
    setBody((prev) => (prev === target ? prev : `max(${prev}, ${target})`));
    const t = setTimeout(settle, SETTLE_FALLBACK_MS);
    return () => clearTimeout(t);
  }, [target, settle]);

  const onTransitionEnd = (e: TransitionEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && e.propertyName === "transform") settle();
  };

  const resultsH = state.resultsExpanded ? SHEET_HEIGHTS.resultsExpanded : SHEET_HEIGHTS.results;
  const { handlers, consumeDragClick } = useSheetDrag({
    layerRef,
    current: resultsH,
    snaps: RESULTS_SNAPS,
    transformFor: (h) => `translateY(calc(100% - (${h}px + var(--sg-sab-extra, 0px))))`,
    onDragStart: () => {
      // Palec ciągnie w górę → treść od razu w najwyższej wersji (pod spodem lista, nie pustka).
      if (bodyRef.current) bodyRef.current.style.height = `max(${body}, ${sheetHeightCss(SHEET_HEIGHTS.resultsExpanded)})`;
    },
    onSnap: (h) => {
      if (h !== resultsH) actions.toggleResults();
      else if (prefersReducedMotion()) settle();
      // Ten sam punkt: stan się nie zmieni, więc wysokość treści przywróci `transitionend` (settle).
    },
  });

  return (
    <SheetFooterSlot.Provider value={slot}>
      <div
        ref={layerRef}
        data-sheet-h={sheetHeightKey(layout.height)}
        onTransitionEnd={onTransitionEnd}
        className="absolute inset-0 will-change-transform transition-transform duration-[480ms] ease-[cubic-bezier(0.22,0.8,0.2,1)]"
        style={{ transform: sheetTransformCss(layout.height) }}
      >
        {/* Tło, cień i promień — tylko ta warstwa repaintuje się przy przejściu promienia (300 ms). */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-sg-canvas shadow-[0_-8px_32px_rgba(0,0,0,0.5)] transition-[border-radius] duration-300 ease-[ease]"
          style={{ borderRadius: layout.full ? "0" : "16px 16px 0 0" }}
        />
        {/* Uchwyt 18 px. Na liście wyników zwija/rozwija (stuknięcie) i daje się przeciągnąć;
            gdzie indziej to ozdoba — prototyp miał tam przycisk bez działania z etykietą o liście,
            co myliło czytniki ekranu. Na home przeciąganie celowo wyłączone (prototyp: uchwyt ozdobny). */}
        {isResults ? (
          <button
            type="button"
            aria-label={state.resultsExpanded ? "Zwiń listę" : "Rozwiń listę"}
            aria-expanded={state.resultsExpanded}
            onClick={() => {
              if (consumeDragClick()) return;
              actions.toggleResults();
            }}
            {...handlers}
            // Wizualnie 18 px jak w prototypie; pole dotyku powiększone pseudo-elementem do 24 px (WCAG 2.5.8).
            // touch-action: none tylko na uchwycie — cała lista dalej przewija się palcem.
            className="relative z-[1] flex h-[18px] w-full touch-none items-center justify-center border-0 bg-transparent p-0 after:absolute after:inset-x-0 after:top-0 after:h-[24px] after:content-['']"
          >
            <span aria-hidden="true" className="h-[4px] w-[36px] rounded-[2px] bg-sg-line-strong" />
          </button>
        ) : (
          <div aria-hidden="true" className="relative flex h-[18px] w-full items-center justify-center">
            <span className="h-[4px] w-[36px] rounded-[2px] bg-sg-line-strong" />
          </div>
        )}
        {/* Treść przycięta do swojej wysokości (dawniej robiło to overflow: hidden całego arkusza).
            Zaokrąglenie trzymamy aż do końca wjazdu na pełny ekran: pełnoekranowe ekrany (bilety, profil)
            mają własne kwadratowe tło, które inaczej wystawałoby w rogach jadącego arkusza.
            Przełączenie na 0 dzieje się w spoczynku, gdy tło arkusza ma już ten sam kolor w rogach. */}
        <div
          ref={bodyRef}
          className="absolute inset-x-0 top-0 overflow-hidden"
          style={{ height: body, borderRadius: body === "100%" ? 0 : "16px 16px 0 0" }}
        >
          <SheetContent state={state} />
        </div>
      </div>
      {/* Slot stopek: przyklejony do dołu ramy, ponad warstwą arkusza (później w DOM = wyżej). */}
      <div ref={setSlot} className="absolute inset-x-0 bottom-0" />
    </SheetFooterSlot.Provider>
  );
}
