// Obiekty na mapie jako warstwy WebGL (MapLibre), a nie markery DOM.
// Przy ~35 obiektach (pilot + prawdziwe z OSM) każdy marker DOM byłby osobną warstwą kompozytora
// przesuwaną co klatkę kamery (700 ms lotu), a etykiety nachodziłyby na siebie. Tu:
//  - home: źródło z klastrowaniem (kółko z liczbą), pojedyncze obiekty = kropka z prototypu
//    (biała 22 px z ciemnym środkiem 8 px), nazwy dopiero od zoomu 14.5 i bez nakładania (kolizje MapLibre),
//  - wyniki: kropki dla wyników bez pigułki z ceną (pigułki DOM ma tylko DOM_PIN_LIMIT najbliższych).
// Warstwy WebGL nie są fokusowalne — ścieżką klawiatury i czytnika jest lista wyników (aria-label mapy to mówi).

import type { ExpressionSpecification, GeoJSONSource, Map as MlMap, PointLike } from "maplibre-gl";
import type { LngLatTuple } from "./camera";

export const FAC_HOME_SOURCE = "sg-fac-home";
export const FAC_REST_SOURCE = "sg-fac-rest";

const L = {
  clusterHalo: "sg-fac-cluster-halo",
  cluster: "sg-fac-cluster",
  clusterCount: "sg-fac-cluster-count",
  dotHalo: "sg-fac-dot-halo",
  dot: "sg-fac-dot",
  dotCore: "sg-fac-dot-core",
  label: "sg-fac-label",
  restDot: "sg-fac-rest-dot",
} as const;

/** Warstwy widoczne tylko na home (wygaszane przejściem przezroczystości przy zmianie ekranu). */
const HOME_CIRCLES = [L.clusterHalo, L.cluster, L.dotHalo, L.dot, L.dotCore] as const;
const HOME_SYMBOLS = [L.clusterCount, L.label] as const;

/** Etykiety obiektów dopiero przy zbliżeniu — na kadrze całego Lublina nazwy by się zlewały. */
export const LABEL_MIN_ZOOM = 14.5;
/** Klastry do zoomu 14 włącznie, promień 48 px (jak palec + margines). */
const CLUSTER_MAX_ZOOM = 14;
const CLUSTER_RADIUS = 48;
/** Pinezki prototypu gasną/pojawiają się w 250 ms. */
const FADE_MS = 250;
/** Promień dotyku: kropka ma 22 px, a cel dotyku ma mieć ≥ 24 px (z zapasem na palec). */
const HIT_PX = 14;

// Fonty z tego samego serwera glifów co etykiety ulic (style.ts) — „Bold” ≈ wagi 600 z prototypu.
const FONT_BOLD = ["Noto Sans Bold"];

export interface FacilityPoint {
  id: string;
  at: LngLatTuple;
  /** Krótka nazwa (etykieta kropki). */
  label: string;
}

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

function toCollection(points: FacilityPoint[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: points.map((p) => ({
      type: "Feature",
      properties: { id: p.id, label: p.label },
      geometry: { type: "Point", coordinates: p.at },
    })),
  };
}

const CLUSTER = ["has", "point_count"] as ExpressionSpecification;
const SINGLE = ["!", ["has", "point_count"]] as ExpressionSpecification;
/** Rozmiar kółka klastra rośnie skokowo z liczbą obiektów (16 / 19 / 22 px promienia). */
const clusterRadius = (extra: number) =>
  ["step", ["get", "point_count"], 16 + extra, 10, 19 + extra, 25, 22 + extra] as unknown as number;

/** Dodaje źródła i warstwy (raz, po `load`). `reduced` = bez przejść przezroczystości. */
export function addFacilityLayers(map: MlMap, opts: { reduced: boolean }) {
  if (map.getSource(FAC_HOME_SOURCE)) return;
  const fade = { duration: opts.reduced ? 0 : FADE_MS, delay: 0 };
  map.addSource(FAC_HOME_SOURCE, {
    type: "geojson",
    data: EMPTY,
    cluster: true,
    clusterRadius: CLUSTER_RADIUS,
    clusterMaxZoom: CLUSTER_MAX_ZOOM,
  });
  map.addSource(FAC_REST_SOURCE, { type: "geojson", data: EMPTY });

  // Cień pod kropką/klastrem: miękkie ciemne kółko zamiast box-shadow (0 2px 8px rgba(0,0,0,.6)) z prototypu.
  map.addLayer({
    id: L.clusterHalo,
    type: "circle",
    source: FAC_HOME_SOURCE,
    filter: CLUSTER,
    paint: { "circle-radius": clusterRadius(4), "circle-color": "#000000", "circle-opacity": 0.45, "circle-blur": 0.6, "circle-translate": [0, 2], "circle-opacity-transition": fade },
  });
  map.addLayer({
    id: L.cluster,
    type: "circle",
    source: FAC_HOME_SOURCE,
    filter: CLUSTER,
    paint: { "circle-radius": clusterRadius(0), "circle-color": "#F5F5F5", "circle-opacity-transition": fade },
  });
  map.addLayer({
    id: L.clusterCount,
    type: "symbol",
    source: FAC_HOME_SOURCE,
    filter: CLUSTER,
    layout: {
      "text-field": ["get", "point_count_abbreviated"],
      "text-font": FONT_BOLD,
      "text-size": 13,
      "text-allow-overlap": true,
      "text-ignore-placement": true,
    },
    paint: { "text-color": "#09090B", "text-opacity-transition": fade },
  });
  map.addLayer({
    id: L.dotHalo,
    type: "circle",
    source: FAC_HOME_SOURCE,
    filter: SINGLE,
    paint: { "circle-radius": 13, "circle-color": "#000000", "circle-opacity": 0.4, "circle-blur": 0.6, "circle-translate": [0, 2], "circle-opacity-transition": fade },
  });
  map.addLayer({
    id: L.dot,
    type: "circle",
    source: FAC_HOME_SOURCE,
    filter: SINGLE,
    paint: { "circle-radius": 11, "circle-color": "#F5F5F5", "circle-opacity-transition": fade },
  });
  map.addLayer({
    id: L.dotCore,
    type: "circle",
    source: FAC_HOME_SOURCE,
    filter: SINGLE,
    paint: { "circle-radius": 4, "circle-color": "#09090B", "circle-opacity-transition": fade },
  });
  map.addLayer({
    id: L.label,
    type: "symbol",
    source: FAC_HOME_SOURCE,
    filter: SINGLE,
    minzoom: LABEL_MIN_ZOOM,
    layout: {
      "text-field": ["get", "label"],
      "text-font": FONT_BOLD,
      "text-size": 12,
      // Etykieta po prawej od kropki, a gdy tam brak miejsca — po lewej (jak „flip” z prototypu).
      "text-variable-anchor": ["left", "right"],
      "text-radial-offset": 1.45,
      "text-justify": "auto",
      "text-optional": true,
      "text-padding": 3,
      "text-max-width": 14,
    },
    // Obwódka tekstu zamiast podwójnego text-shadow z prototypu (ten sam efekt czytelności na mapie).
    paint: { "text-color": "#F5F5F5", "text-halo-color": "#09090B", "text-halo-width": 1.6, "text-halo-blur": 0.6, "text-opacity-transition": fade },
  });
  // Wyniki bez pigułki: mała ciemna kropka z jasną obwódką (kolory pigułki „niezaznaczonej”).
  map.addLayer({
    id: L.restDot,
    type: "circle",
    source: FAC_REST_SOURCE,
    paint: {
      "circle-radius": 6,
      "circle-color": "#1F1F22",
      "circle-stroke-color": "#A1A1AA",
      "circle-stroke-width": 1.5,
      "circle-opacity-transition": fade,
      "circle-stroke-opacity-transition": fade,
    },
  });
}

/** Dane: wszystkie obiekty na home (klastrowane) i wyniki bez pigułki DOM. */
export function setFacilityData(map: MlMap, home: FacilityPoint[], rest: FacilityPoint[]) {
  (map.getSource(FAC_HOME_SOURCE) as GeoJSONSource | undefined)?.setData(toCollection(home));
  (map.getSource(FAC_REST_SOURCE) as GeoJSONSource | undefined)?.setData(toCollection(rest));
}

/** Widoczność warstw home (przejście 250 ms ustawione przy dodaniu warstw). */
export function setHomeVisible(map: MlMap, on: boolean) {
  if (!map.getLayer(L.dot)) return;
  const op = on ? 1 : 0;
  for (const id of HOME_CIRCLES) map.setPaintProperty(id, "circle-opacity", id === L.clusterHalo ? 0.45 * op : id === L.dotHalo ? 0.4 * op : op);
  for (const id of HOME_SYMBOLS) map.setPaintProperty(id, "text-opacity", op);
}

export function setRestVisible(map: MlMap, on: boolean) {
  if (!map.getLayer(L.restDot)) return;
  map.setPaintProperty(L.restDot, "circle-opacity", on ? 1 : 0);
  map.setPaintProperty(L.restDot, "circle-stroke-opacity", on ? 1 : 0);
}

export type FacilityHit =
  | { type: "cluster"; clusterId: number; at: LngLatTuple }
  | { type: "home"; id: string }
  | { type: "rest"; id: string };

/**
 * Co jest pod palcem: szukamy w kwadracie ±14 px (cel dotyku większy niż sama kropka),
 * najbliższy obiekt wygrywa. `home`/`rest` decydują, które warstwy w ogóle są teraz aktywne.
 */
export function hitFacility(map: MlMap, point: { x: number; y: number }, active: { home: boolean; rest: boolean }): FacilityHit | null {
  const layers = [
    ...(active.home ? [L.cluster, L.dot, L.label] : []),
    ...(active.rest ? [L.restDot] : []),
  ].filter((id) => map.getLayer(id));
  if (layers.length === 0) return null;
  const box: [PointLike, PointLike] = [
    [point.x - HIT_PX, point.y - HIT_PX],
    [point.x + HIT_PX, point.y + HIT_PX],
  ];
  const features = map.queryRenderedFeatures(box, { layers });
  let best: { f: (typeof features)[number]; d: number } | null = null;
  for (const f of features) {
    if (f.geometry.type !== "Point") continue;
    const [lng, lat] = f.geometry.coordinates as LngLatTuple;
    const p = map.project([lng, lat]);
    const d = (p.x - point.x) ** 2 + (p.y - point.y) ** 2;
    if (!best || d < best.d) best = { f, d };
  }
  if (!best) return null;
  const props = best.f.properties ?? {};
  const at = (best.f.geometry as GeoJSON.Point).coordinates as LngLatTuple;
  if (props.cluster) return { type: "cluster", clusterId: Number(props.cluster_id), at };
  const id = String(props.id ?? "");
  if (!id) return null;
  return best.f.layer.id === L.restDot ? { type: "rest", id } : { type: "home", id };
}

/** Zoom, przy którym klaster się rozpada (do lotu kamery po stuknięciu w klaster). */
export function clusterExpansionZoom(map: MlMap, clusterId: number): Promise<number> {
  const src = map.getSource(FAC_HOME_SOURCE) as GeoJSONSource | undefined;
  return src ? src.getClusterExpansionZoom(clusterId) : Promise.reject(new Error("brak źródła"));
}
