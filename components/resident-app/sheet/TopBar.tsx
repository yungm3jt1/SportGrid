"use client";

import { useResident } from "../state/store";
import { queryTitle, querySub } from "../state/selectors";
import { Icon } from "../ui/Icon";

// Pływające paski nad mapą (top 56, po 16 px od krawędzi, wysokość 52, radius 8, tło #151517):
//   home    — duży przycisk "Szukaj obiektu lub sportu" z cieniem
//   search  — pole tekstowe z obwódką 1 px #3A3A3F (bez cienia — arkusz pod spodem jest już wysoki)
//   results — wstecz + podsumowanie zapytania; klik w podsumowanie wraca do edycji filtrów
// Na pozostałych ekranach pasek nie istnieje (arkusz zasłania mapę albo obiekt ma własny nagłówek).

const BAR = "absolute left-[16px] right-[16px] top-[56px] h-[52px] rounded-[8px] bg-sg-surface";
const SHADOW = "shadow-[0_6px_24px_rgba(0,0,0,0.55)]";
const ICON_BTN = "flex size-[44px] shrink-0 items-center justify-center border-0 bg-transparent text-sg-text";

export function TopBar() {
  const { state, actions, data } = useResident();

  if (state.screen === "home") {
    return (
      <button
        type="button"
        onClick={() => actions.openSearch()}
        className={`${BAR} ${SHADOW} flex items-center gap-[12px] border-0 px-[16px] text-left text-[16px] font-[500] text-sg-text-2`}
      >
        <span className="flex text-sg-text">
          <Icon name="search" />
        </span>
        Szukaj obiektu lub sportu
      </button>
    );
  }

  if (state.screen === "search") {
    return (
      // Pole ma outline: none (prototyp), więc fokus klawiatury pokazuje obrys całego paska (jak w AuthSheet).
      <div
        className={`${BAR} flex items-center px-[4px] shadow-[0_0_0_1px_#3A3A3F] has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-sg-text`}
      >
        <button type="button" aria-label="Zamknij wyszukiwanie" onClick={() => actions.back()} className={ICON_BTN}>
          <Icon name="back" />
        </button>
        {/* Pole kontrolowane przez store: wpisany tekst przetrwa przejście do wyników i z powrotem. */}
        <input
          type="search"
          aria-label="Szukaj obiektu lub sportu"
          placeholder="Szukaj obiektu lub sportu"
          value={state.query}
          onChange={(e) => actions.setQuery(e.target.value)}
          className="h-[44px] min-w-0 grow border-0 bg-transparent px-[4px] font-[inherit] text-[16px] font-[500] text-sg-text outline-none"
        />
      </div>
    );
  }

  if (state.screen === "results") {
    // Tytuł i podtytuł ("Pływanie" / "Dziś 18:00 · 2 osoby") z selektorów — ten sam tekst co w reszcie aplikacji,
    // a dzień liczony z data.days (zegar serwera, strefa Warszawy), nie z Date.now().
    const q = { title: queryTitle(state), sub: querySub(state, data) };
    return (
      <div className={`${BAR} ${SHADOW} flex items-center px-[4px] animate-[sg-fade_260ms_ease]`}>
        <button type="button" aria-label="Wróć do mapy" onClick={() => actions.back()} className={ICON_BTN}>
          <Icon name="back" />
        </button>
        <button
          type="button"
          onClick={() => actions.openSearch()}
          className="flex h-[44px] grow flex-col justify-center gap-[1px] border-0 bg-transparent px-[4px] text-left text-sg-text"
        >
          <span className="text-[15px] font-[600]">{q.title}</span>
          <span className="text-[12px] text-sg-text-2">{q.sub}</span>
        </button>
      </div>
    );
  }

  return null;
}

/**
 * Przycisk "Pokaż moją lokalizację" — tylko na home, 20 px nad arkuszem (186 + 20 = 206).
 * Nie przesuwa kamery, jedynie odtwarza puls wokół kropki użytkownika (jak w prototypie).
 */
export function LocateButton() {
  const { state, actions } = useResident();
  if (state.screen !== "home") return null;
  return (
    <button
      type="button"
      aria-label="Pokaż moją lokalizację"
      onClick={() => actions.locate()}
      className="absolute bottom-[206px] right-[16px] flex size-[44px] items-center justify-center rounded-[8px] border-0 bg-sg-surface text-sg-text shadow-[0_6px_24px_rgba(0,0,0,0.55)]"
    >
      <Icon name="locate" />
    </button>
  );
}
