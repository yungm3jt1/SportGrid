// Kamera mapy mieszkańca: krzywe ruchu i docelowy kadr dla każdego ekranu.
// Prototyp przesuwał warstwę SVG transformem CSS (700 ms, cubic-bezier(0.22, 0.8, 0.2, 1)).
// MapLibre animuje kamerę sam, ale przyjmuje easing jako funkcję t → postęp,
// więc odtwarzamy dokładnie tę samą krzywą Béziera rozwiązując ją numerycznie.

import type { Screen } from "../state/types";
// Wysokości arkusza (px) — z nich liczymy, ile mapy naprawdę widać.
import { SHEET_HEIGHTS } from "../state/selectors";

/** Punkt na mapie w kolejności MapLibre/GeoJSON: [lng, lat]. */
export type LngLatTuple = [number, number];

/**
 * Zamienia cubic-bezier(x1, y1, x2, y2) z CSS na funkcję easing.
 * CSS definiuje krzywą parametrycznie (x(s), y(s)), a my dostajemy czas t = x,
 * więc trzeba odwrócić x(s): Newton (szybki) z bisekcją jako asekuracją.
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  // Współczynniki wielomianu 3. stopnia (punkty 0,0 i 1,1 są stałe).
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (s: number) => ((ax * s + bx) * s + cx) * s;
  const sampleY = (s: number) => ((ay * s + by) * s + cy) * s;
  const slopeX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;

  const solveS = (x: number) => {
    // Newton: zbiega w 2–4 krokach dla typowych krzywych UI.
    let s = x;
    for (let i = 0; i < 8; i++) {
      const err = sampleX(s) - x;
      if (Math.abs(err) < 1e-6) return s;
      const d = slopeX(s);
      if (Math.abs(d) < 1e-6) break; // płaska pochodna — Newton by "wystrzelił"
      s -= err / d;
    }
    // Bisekcja: zawsze zbieżna, bo x(s) jest monotoniczne na [0, 1].
    let lo = 0;
    let hi = 1;
    s = x;
    for (let i = 0; i < 40; i++) {
      const v = sampleX(s);
      if (Math.abs(v - x) < 1e-6) return s;
      if (v < x) lo = s;
      else hi = s;
      s = (lo + hi) / 2;
    }
    return s;
  };

  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return sampleY(solveS(t));
  };
}

/** Krzywa kamery i arkusza z prototypu (--ease-sg). */
export const easeSg = cubicBezier(0.22, 0.8, 0.2, 1);
/** Krzywa rysowania trasy z prototypu (sg-draw: cubic-bezier(0.3, 0.7, 0.2, 1)) — jedyne źródło tej krzywej. */
export const easeSgDraw = cubicBezier(0.3, 0.7, 0.2, 1);

/** Czas ruchu kamery z prototypu (transition: transform 700ms). */
export const CAMERA_MS = 700;

/** Dół paska wyszukiwania na home: top 56 + wysokość 52. */
const TOP_BAR_BOTTOM = 108;
/**
 * Oddech między krawędzią zasłony a pinezką. Musi wyjść poza cień zasłony, bo mapa leży POD nią:
 * cień paska (0 6px 24px) sięga ~30 px w dół, cień arkusza (0 -8px 32px) ~40 px w górę —
 * pinezka bliżej wyglądała na wyszarzoną. W prototypie pinezki też stoją z dala od krawędzi.
 */
const GAP_TOP = 40;
const GAP_BOTTOM = 52;
/** Boki: etykiety pinezek z kropką mają ~100 px szerokości w jedną stronę. */
const SIDE = 40;

/** Czy użytkownik prosi o ograniczenie ruchu — wtedy kamera skacze (duration 0). */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export interface CameraInput {
  screen: Screen;
  resultsExpanded: boolean;
  /** Widoczne pinezki bieżącego ekranu [lng, lat] (home: obiekty, wyniki: lista). */
  points: LngLatTuple[];
  /** Klucz zbioru pinezek — zmiana listy wyników = nowy kadr. */
  pointsKey: string;
  /** Obiekt pokazywany na ekranach szczegółu (facility/confirmed/ticket/gate). */
  focus: { id: string; at: LngLatTuple } | null;
  user: LngLatTuple;
  /**
   * O ile pasek u góry leży niżej niż w prototypie (--sg-top − 56 px): w trybie standalone pod
   * Dynamic Island. 0 w karcie Safari. Bez tego pinezki mogłyby stanąć pod paskiem wyszukiwania.
   */
  topExtra?: number;
}

export interface CameraTarget {
  /** Klucz kadru — kamera rusza tylko, gdy klucz się zmieni (nie przy każdym renderze). */
  key: string;
  bounds: [LngLatTuple, LngLatTuple];
  padding: { top: number; bottom: number; left: number; right: number };
  maxZoom: number;
}

/** Prostokąt [sw, ne] obejmujący wszystkie punkty. */
export function boundsOf(points: LngLatTuple[]): [LngLatTuple, LngLatTuple] {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const [lng, lat] of points) {
    if (lng < w) w = lng;
    if (lng > e) e = lng;
    if (lat < s) s = lat;
    if (lat > n) n = lat;
  }
  return [
    [w, s],
    [e, n],
  ];
}

const DETAIL: Screen[] = ["facility", "confirmed", "ticket", "gate"];

/**
 * Kadr dla ekranu. Prototyp miał stałe kadry na sztucznej mapie 780×1100;
 * na prawdziwych współrzędnych odtwarzamy ich intencję przez fitBounds
 * z paddingiem równym zasłoniętej części ekranu (pasek u góry, arkusz u dołu).
 * Zwraca null, gdy kamera ma zostać tam, gdzie jest (search/tickets/profile — mapa
 * jest wtedy przykryta i prototyp też jej nie ruszał).
 */
export function cameraFor(input: CameraInput): CameraTarget | null {
  const { screen, user } = input;
  const extra = Math.max(0, Math.round(input.topExtra ?? 0));

  if (DETAIL.includes(screen)) {
    const f = input.focus;
    if (!f) return null;
    // Prototyp: środek odcinka użytkownik–obiekt na wysokości 340 px ekranu 844.
    // Środek kadru = (844 + top - bottom) / 2 = 340 → bottom - top = 164;
    // przy top 88 daje bottom 252 (arkusz 96 + zapas na pinezkę i oddech).
    return {
      key: `detail:${f.id}:${extra}`,
      bounds: boundsOf([user, f.at]),
      padding: { top: 88 + extra, bottom: 252, left: 56, right: 56 },
      maxZoom: 16,
    };
  }

  if (screen === "results") {
    const sheet = input.resultsExpanded ? SHEET_HEIGHTS.resultsExpanded : SHEET_HEIGHTS.results;
    return {
      key: `results:${input.pointsKey}:${sheet}:${extra}`,
      bounds: boundsOf([user, ...input.points]),
      padding: { top: TOP_BAR_BOTTOM + GAP_TOP + extra, bottom: sheet + GAP_BOTTOM, left: SIDE, right: SIDE },
      maxZoom: 15.5,
    };
  }

  if (screen === "home") {
    return {
      key: `home:${input.pointsKey}:${extra}`,
      bounds: boundsOf([user, ...input.points]),
      padding: { top: TOP_BAR_BOTTOM + GAP_TOP + extra, bottom: SHEET_HEIGHTS.home + GAP_BOTTOM, left: SIDE, right: SIDE },
      maxZoom: 15.5,
    };
  }

  return null;
}
