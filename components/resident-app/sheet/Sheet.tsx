"use client";

import { useResident } from "../state/store";
import type { ResidentState } from "../state/types";
import { sheetLayout } from "../state/selectors";
import { Home } from "../screens/Home";
import { Search } from "../screens/Search";
import { Results } from "../screens/Results";
import { Confirmed } from "../screens/Confirmed";
import { Tickets } from "../screens/Tickets";
import { Profile } from "../screens/Profile";
import { Facility } from "../screens/facility/Facility";

// Dolny arkusz — jeden element, który zmienia wysokość między ekranami zamiast podmieniać widoki.
// Dzięki temu mapa pod spodem zostaje na miejscu, a przejście wygląda jak „podciąganie” karty.
// Wysokości z prototypu (ekran 390×844):
//   home 186 · search 724 · results 396 (rozwinięty 520) · facility przed odsłonięciem 96
//   pełny (facility po 560 ms, confirmed, tickets, profile, ticket, gate) = 100% ramy, bez zaokrągleń.

// Jedno źródło wysokości: selektor w state/selectors.ts (z niego liczy też kamera mapy padding dolny),
// tu tylko re-eksport, żeby ekrany mogły importować z "sheet/Sheet" jak dotąd.
export { SHEET_HEIGHTS, sheetLayout } from "../state/selectors";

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

  return (
    <div
      className="absolute bottom-0 left-0 right-0 overflow-hidden bg-sg-canvas shadow-[0_-8px_32px_rgba(0,0,0,0.5)] transition-[height,border-radius] duration-[480ms,300ms] ease-[cubic-bezier(0.22,0.8,0.2,1),ease]"
      // Wysokość i promień zależą od stanu — tylko te dwie wartości idą inline (animuje je transition).
      style={{
        height: layout.height === "full" ? "100%" : `${layout.height}px`,
        borderRadius: layout.full ? "0" : "16px 16px 0 0",
      }}
    >
      {/* Uchwyt 18 px. Klikalny tylko na liście wyników (zwija/rozwija); gdzie indziej to ozdoba —
          prototyp miał tam przycisk bez działania z etykietą o liście, co myliło czytniki ekranu. */}
      {isResults ? (
        <button
          type="button"
          aria-label={state.resultsExpanded ? "Zwiń listę" : "Rozwiń listę"}
          aria-expanded={state.resultsExpanded}
          onClick={() => actions.toggleResults()}
          // Wizualnie 18 px jak w prototypie; pole dotyku powiększone pseudo-elementem do 24 px (WCAG 2.5.8).
          // Więcej się nie da: nad uchwytem arkusz ucina (overflow hidden), a pod nim od razu zaczyna się
          // pierwszy wiersz wyników — 6 px zachodzi tylko na jego górny padding (12 px).
          className="relative z-[1] flex h-[18px] w-full items-center justify-center border-0 bg-transparent p-0 after:absolute after:inset-x-0 after:top-0 after:h-[24px] after:content-['']"
        >
          <span aria-hidden="true" className="h-[4px] w-[36px] rounded-[2px] bg-sg-line-strong" />
        </button>
      ) : (
        <div aria-hidden="true" className="flex h-[18px] w-full items-center justify-center">
          <span className="h-[4px] w-[36px] rounded-[2px] bg-sg-line-strong" />
        </div>
      )}
      <SheetContent state={state} />
    </div>
  );
}
