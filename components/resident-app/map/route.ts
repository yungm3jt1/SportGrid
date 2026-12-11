// Trasa piesza na mapie: pobranie (z cache), warstwy i animacja "rysowania".
// Prototyp rysował trasę przez stroke-dashoffset na ścieżce SVG. W MapLibre linia
// nie ma dasharray z offsetem, więc ten sam efekt robimy line-gradient po
// line-progress (0 = początek, 1 = koniec linii): wszystko przed postępem p jest
// białe, reszta przezroczysta, a p animujemy w requestAnimationFrame.

import type { ExpressionSpecification, GeoJSONSource, Map as MlMap } from "maplibre-gl";
import { fetchWalkRoute, type WalkRoute } from "@/lib/demo/route";
import { estimateWalk } from "@/lib/demo/location";
import { easeSgDraw, type LngLatTuple } from "./camera";

export type { WalkRoute };

const LINE = "#F5F5F5";
const LINE_CLEAR = "rgba(245,245,245,0)";
const CASING = "#09090B";

// ── Dane ─────────────────────────────────────────────────────────────────────

/**
 * Trasa użytkownik → obiekt. Wspólny cache żądań jest w lib/demo/route (mapa główna
 * i pasek w arkuszu pytają raz). Gdy routing nie odpowie, rysujemy odcinek prosty
 * z szacunkiem czasu, żeby ekran obiektu nigdy nie został bez trasy.
 */
export function getWalkRoute(from: LngLatTuple, to: LngLatTuple, signal?: AbortSignal): Promise<WalkRoute> {
  const a = { lng: from[0], lat: from[1] };
  const b = { lng: to[0], lat: to[1] };
  return fetchWalkRoute(a, b, signal)
    .then((r) => {
      if (!r.coordinates || r.coordinates.length < 2) throw new Error("pusta trasa");
      return r;
    })
    .catch((e: unknown) => {
      if (signal?.aborted) throw e; // przerwane przez nas — nie podstawiaj zapasu
      // DEMO: zapasowa trasa w linii prostej, gdy /api/demo/walk-route nie odpowie.
      return { coordinates: [from, to], ...estimateWalk(a, b), source: "fallback" as const };
    });
}

// ── Warstwy ──────────────────────────────────────────────────────────────────

export interface RouteLayerIds {
  source: string;
  casing: string;
  line: string;
}

export const mainRouteIds: RouteLayerIds = { source: "sg-route", casing: "sg-route-casing", line: "sg-route-line" };

/** Gradient "narysowane do p": step zamiast interpolate daje ostrą krawędź jak dashoffset. */
export function drawGradient(p: number): ExpressionSpecification {
  // Przy p ≥ 1 przesuwamy próg za koniec linii, żeby ostatni piksel też był biały.
  const stop = p >= 1 ? 2 : Math.max(0, p);
  return ["step", ["line-progress"], LINE, stop, LINE_CLEAR];
}

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

/**
 * Dodaje źródło (lineMetrics: true — bez tego line-progress nie działa) i dwie warstwy:
 * obwódka #09090B 10 px oraz linia #F5F5F5 4.5 px. `transitions` = przejścia opacity
 * z prototypu (mapa główna); pasek w arkuszu ich nie ma (obwódka widoczna od razu).
 * `scale` mnoży grubości — w prototypie pasek trasy był tym samym SVG pomniejszonym o bz ≤ 0.74.
 */
export function addRouteLayers(
  map: MlMap,
  ids: RouteLayerIds,
  opts: { transitions: boolean; visible: boolean; scale?: number },
) {
  const k = opts.scale ?? 1;
  if (map.getSource(ids.source)) return;
  map.addSource(ids.source, { type: "geojson", data: EMPTY, lineMetrics: true });
  const op = opts.visible ? 1 : 0;
  map.addLayer({
    id: ids.casing,
    type: "line",
    source: ids.source,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": CASING,
      "line-width": 10 * k,
      "line-opacity": op,
      // Prototyp: transition: opacity 300ms ease 300ms
      "line-opacity-transition": opts.transitions ? { duration: 300, delay: 300 } : { duration: 0, delay: 0 },
    },
  });
  map.addLayer({
    id: ids.line,
    type: "line",
    source: ids.source,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-width": 4.5 * k,
      "line-gradient": drawGradient(0),
      "line-opacity": op,
      // Prototyp: opacity 200ms ease (znikanie po wyjściu z ekranu obiektu)
      "line-opacity-transition": opts.transitions ? { duration: 200, delay: 0 } : { duration: 0, delay: 0 },
    },
  });
}

export function setRouteData(map: MlMap, ids: RouteLayerIds, coords: LngLatTuple[] | null) {
  const src = map.getSource(ids.source) as GeoJSONSource | undefined;
  if (!src) return;
  src.setData(
    coords && coords.length >= 2
      ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } }
      : EMPTY,
  );
}

export function setRouteOpacity(map: MlMap, ids: RouteLayerIds, visible: boolean) {
  if (!map.getLayer(ids.line)) return;
  map.setPaintProperty(ids.casing, "line-opacity", visible ? 1 : 0);
  map.setPaintProperty(ids.line, "line-opacity", visible ? 1 : 0);
}

export function setRouteProgress(map: MlMap, ids: RouteLayerIds, p: number) {
  if (!map.getLayer(ids.line)) return;
  map.setPaintProperty(ids.line, "line-gradient", drawGradient(p));
}

/**
 * Animuje rysowanie trasy: postęp 0 → 1 w `durationMs` po `delayMs`,
 * z krzywą cubic-bezier(0.3, 0.7, 0.2, 1). `delayMs` liczymy od `startedAt`
 * (moment wejścia na ekran), więc jeśli dane trasy przyszły później, rysowanie
 * nie czeka drugi raz — dogania oś czasu prototypu.
 * Zwraca funkcję anulującą (unmount / zmiana obiektu).
 */
export function animateRouteDraw(
  map: MlMap,
  ids: RouteLayerIds,
  opts: {
    durationMs: number;
    delayMs: number;
    reduced: boolean;
    startedAt?: number;
    /** true = linia jest zasłonięta (pełny arkusz): zamiast rysować klatka po klatce, od razu stan końcowy. */
    paused?: () => boolean;
  },
): () => void {
  if (opts.reduced) {
    // Ograniczony ruch: trasa od razu cała, bez animacji.
    setRouteProgress(map, ids, 1);
    return () => {};
  }
  const t0 = (opts.startedAt ?? performance.now()) + opts.delayMs;
  let raf = 0;
  let last = -1;
  const tick = (now: number) => {
    // Niewidoczna linia nie potrzebuje 54 aktualizacji gradientu (każda to przebudowa tekstury).
    if (opts.paused?.()) {
      setRouteProgress(map, ids, 1);
      return;
    }
    const x = Math.min(1, Math.max(0, (now - t0) / opts.durationMs));
    const p = easeSgDraw(x);
    // Aktualizujemy styl tylko przy widocznej zmianie (każde ustawienie gradientu
    // przebudowuje teksturę linii) — krok 0.4% to < 1 px na typowej trasie.
    if (Math.abs(p - last) > 0.004 || x === 1) {
      setRouteProgress(map, ids, p);
      last = p;
    }
    if (x < 1) raf = requestAnimationFrame(tick);
  };
  setRouteProgress(map, ids, 0);
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}
