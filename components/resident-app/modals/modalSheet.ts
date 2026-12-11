import type { CSSProperties } from "react";

// Wspólny wygląd arkuszy modalnych (płatność, logowanie) — prototyp: radius 16 u góry, #151517,
// padding 22/16/22, wjazd sg-up 380 ms. Dochodzi powłoka iOS:
//  - dół rośnie do wstawki paska Home (34 px), ale przy otwartej klawiaturze wraca do 22 px,
//  - cały arkusz stoi nad klawiaturą (bottom = --sg-kb, ustawia useStandaloneShell), przejście 250 ms
//    (wyłącznik ruchu w resident.css zeruje je przy prefers-reduced-motion).

export const MODAL_SHEET_CLASS =
  "absolute right-0 left-0 flex flex-col gap-[16px] rounded-[16px_16px_0_0] bg-sg-surface px-[16px] pt-[22px] outline-none animate-[sg-up_380ms_cubic-bezier(0.22,0.8,0.2,1)]";

export const MODAL_SHEET_STYLE: CSSProperties = {
  bottom: "var(--sg-kb, 0px)",
  // Z klawiaturą (--sg-kb > 0) różnica spada poniżej zera → zostaje 22 px prototypu.
  paddingBottom: "max(22px, calc(var(--sg-sab, 0px) - var(--sg-kb, 0px)))",
  transition: "bottom 250ms cubic-bezier(0.22, 0.8, 0.2, 1)",
};

/** Zamknięcie: arkusz zjeżdża w 240 ms, tło gaśnie w 200 ms (krótsze — znika, zanim arkusz zniknie). */
export const MODAL_EXIT_MS = 240;
export const MODAL_BACKDROP_EXIT = { duration: 200, easing: "ease" } as const;
