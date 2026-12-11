// Geometria dolnego arkusza jako wyrażenia CSS — jedno źródło dla Sheet (render) i useSheetDrag (gest).
// Wysokości w px z prototypu (SHEET_HEIGHTS) + bezpieczne wstawki iOS:
//  - niskie arkusze (home, wyniki, podgląd obiektu) rosną o nadwyżkę paska Home ponad 20 px,
//    które prototyp już rezerwował (--sg-sab-extra; w karcie Safari = 0, więc piksele prototypu),
//  - wysoki arkusz wyszukiwarki nie może wjechać pod pasek wyszukiwania na niskich ekranach (SE 667, 780).
// Zmienne definiuje grupa C w styles/resident.css; fallbacki w var() trzymają prototyp, gdyby ich zabrakło.

import { SHEET_HEIGHTS } from "../state/selectors";

export type SheetHeight = number | "full";

/** Odstęp góry arkusza wyszukiwarki od --sg-top: pasek 52 px + 12 px oddechu (prototyp: 844 − 724 = 120 = 56 + 64). */
const SEARCH_TOP_GAP = 64;

/** Widoczna wysokość arkusza jako CSS (procenty względem ramy — arkusz ma zawsze 100% jej wysokości). */
export function sheetHeightCss(h: SheetHeight): string {
  if (h === "full") return "100%";
  if (h === SHEET_HEIGHTS.search) return `min(${h}px, 100% - var(--sg-top, 56px) - ${SEARCH_TOP_GAP}px)`;
  // Home kończy się dolną nawigacją, która sama wchodzi w strefę paska Home (BottomNav) —
  // bez nadwyżki arkusz ma 186 px z prototypu także w PWA, a nawigacja nie wisi za wysoko.
  if (h === SHEET_HEIGHTS.home) return `${h}px`;
  return `calc(${h}px + var(--sg-sab-extra, 0px))`;
}

/**
 * Przesunięcie warstwy arkusza: ma pełną wysokość ramy i zjeżdża w dół o (100% − h).
 * Animujemy tylko transform (kompozytor), więc przejście nie przelicza układu w żadnej klatce.
 */
export function sheetTransformCss(h: SheetHeight): string {
  return h === "full" ? "translateY(0px)" : `translateY(calc(100% - ${sheetHeightCss(h)}))`;
}

/** Wartość atrybutu data-sheet-h (testy porównują stan końcowy, nie piksele po wstawkach). */
export function sheetHeightKey(h: SheetHeight): string {
  return h === "full" ? "full" : String(h);
}
