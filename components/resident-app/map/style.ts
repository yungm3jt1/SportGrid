// Ciemny styl wektorowy mapy + ładowanie MapLibre.
// Kolory przeniesione 1:1 z ręcznie rysowanej mapy SVG z prototypu (780×1100):
// prototyp miał tylko tło, parki, rzekę, 3 klasy ulic i etykiety — prawdziwe kafle
// (schemat OpenMapTiles z OpenFreeMap) mapujemy na te same role, żeby wyglądało tak samo.

import type { Map as MlMap, StyleSpecification } from "maplibre-gl";

export type Maplibre = typeof import("maplibre-gl");

/** Paleta mapy z SVG prototypu — każdy kolor ma tam swoją rolę. */
export const MAP_COLORS = {
  ground: "#0C0C0E", // <rect> tła mapy
  park: "#0E1611", // poligony parków
  water: "#0B141C", // rzeka (stroke 54)
  minor: "#1B1B1F", // ulice lokalne (stroke 5)
  medium: "#29292E", // ulice zbiorcze (stroke 9)
  major: "#34343A", // aleja główna (stroke 13)
  label: "#6B6B73", // etykiety ulic
  parkLabel: "#4F6B57", // etykieta "Park"
  // Budynków prototyp nie miał; bierzemy kolor powierzchni z palety aplikacji (#151517),
  // żeby zabudowa była czytelna, ale ciemniejsza niż ulice lokalne.
  building: "#151517",
} as const;

/** Kadr startowy, zanim przyjdą dane (okolice obiektów seeda — Lublin). */
export const INITIAL_VIEW = { center: [22.555, 51.245] as [number, number], zoom: 12.5 };

const FONT = ["Noto Sans Regular"];
// Etykieta: polska nazwa, jeśli kafel ją ma, inaczej nazwa lokalna.
const NAME: ["coalesce", ["get", string], ["get", string]] = ["coalesce", ["get", "name:pl"], ["get", "name"]];

/**
 * Szerokości linii rosną z zoomem wykładniczo (jak skala w prototypie).
 * Przy zoomie 15 (typowy kadr miasta) dajemy dokładnie grubości z SVG: 5 / 9 / 13 px.
 */
const width = (z12: number, z15: number, z18: number) =>
  ["interpolate", ["exponential", 1.5], ["zoom"], 12, z12, 15, z15, 18, z18] as unknown as number;

export function sgMapStyle(): StyleSpecification {
  return {
    version: 8,
    name: "SPORTGRID dark",
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    // Bez domyślnych przejść stylu — animujemy tylko to, co prototyp animował (trasa).
    transition: { duration: 0, delay: 0 },
    sources: {
      openmaptiles: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
    },
    layers: [
      { id: "ground", type: "background", paint: { "background-color": MAP_COLORS.ground } },
      {
        id: "landcover-green",
        type: "fill",
        source: "openmaptiles",
        "source-layer": "landcover",
        filter: ["in", ["get", "class"], ["literal", ["grass", "wood"]]],
        paint: { "fill-color": MAP_COLORS.park },
      },
      {
        id: "landuse-green",
        type: "fill",
        source: "openmaptiles",
        "source-layer": "landuse",
        filter: ["in", ["get", "class"], ["literal", ["pitch", "playground", "stadium", "cemetery"]]],
        paint: { "fill-color": MAP_COLORS.park },
      },
      {
        id: "park",
        type: "fill",
        source: "openmaptiles",
        "source-layer": "park",
        paint: { "fill-color": MAP_COLORS.park },
      },
      {
        id: "water",
        type: "fill",
        source: "openmaptiles",
        "source-layer": "water",
        paint: { "fill-color": MAP_COLORS.water },
      },
      {
        id: "waterway",
        type: "line",
        source: "openmaptiles",
        "source-layer": "waterway",
        layout: { "line-cap": "round" },
        paint: { "line-color": MAP_COLORS.water, "line-width": width(1, 6, 18) },
      },
      {
        id: "building",
        type: "fill",
        source: "openmaptiles",
        "source-layer": "building",
        minzoom: 14,
        paint: { "fill-color": MAP_COLORS.building },
      },
      {
        id: "road-path",
        type: "line",
        source: "openmaptiles",
        "source-layer": "transportation",
        minzoom: 14,
        filter: ["==", ["get", "class"], "path"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": MAP_COLORS.minor, "line-width": width(0.5, 1.5, 4) },
      },
      {
        id: "road-minor",
        type: "line",
        source: "openmaptiles",
        "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", ["minor", "service", "track"]]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": MAP_COLORS.minor, "line-width": width(0.8, 5, 16) },
      },
      {
        id: "road-medium",
        type: "line",
        source: "openmaptiles",
        "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", ["secondary", "tertiary"]]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": MAP_COLORS.medium, "line-width": width(1.5, 9, 26) },
      },
      {
        id: "road-major",
        type: "line",
        source: "openmaptiles",
        "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", ["primary", "trunk", "motorway"]]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": MAP_COLORS.major, "line-width": width(2.5, 13, 36) },
      },
      {
        id: "rail",
        type: "line",
        source: "openmaptiles",
        "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", ["rail", "transit"]]],
        paint: { "line-color": MAP_COLORS.minor, "line-width": 1, "line-dasharray": [3, 3] },
      },
      {
        // Główne ulice WERSALIKAMI jak "AL. SPORTOWA" w prototypie.
        id: "label-road-major",
        type: "symbol",
        source: "openmaptiles",
        "source-layer": "transportation_name",
        minzoom: 13,
        filter: ["in", ["get", "class"], ["literal", ["primary", "trunk", "motorway", "secondary"]]],
        layout: {
          "symbol-placement": "line",
          "text-field": NAME,
          "text-font": FONT,
          "text-size": 10,
          "text-transform": "uppercase",
          // letter-spacing 0.6px przy 10px = 0.06em (MapLibre liczy odstęp w em).
          "text-letter-spacing": 0.06,
        },
        paint: { "text-color": MAP_COLORS.label, "text-halo-width": 0 },
      },
      {
        id: "label-road",
        type: "symbol",
        source: "openmaptiles",
        "source-layer": "transportation_name",
        minzoom: 13.5,
        filter: ["in", ["get", "class"], ["literal", ["tertiary", "minor"]]],
        layout: {
          "symbol-placement": "line",
          "text-field": NAME,
          "text-font": FONT,
          "text-size": 10,
          "text-letter-spacing": 0.06,
        },
        paint: { "text-color": MAP_COLORS.label, "text-halo-width": 0 },
      },
      {
        id: "label-park",
        type: "symbol",
        source: "openmaptiles",
        "source-layer": "park",
        minzoom: 14,
        layout: { "text-field": NAME, "text-font": FONT, "text-size": 10, "text-letter-spacing": 0.06 },
        paint: { "text-color": MAP_COLORS.parkLabel, "text-halo-width": 0 },
      },
      // Nazw rzek celowo nie pokazujemy — w prototypie etykieta rzeki jest pusta.
    ],
  };
}

// ── Ładowanie biblioteki ─────────────────────────────────────────────────────

let mlPromise: Promise<Maplibre> | null = null;

/**
 * Adres workera MapLibre. W wersji 6 worker to osobny plik .mjs szukany obok
 * pakietu przez import.meta.url — po zbundlowaniu przez Next ten adres nie istnieje,
 * więc wskazujemy go jawnie. Przeglądarka nie uruchomi Workera z obcej domeny
 * (np. unpkg), dlatego plik leży u nas: public/vendor/maplibre/ (kopia z node_modules,
 * jak leaflet i qrcode w public/vendor). Po aktualizacji maplibre-gl skopiuj go ponownie,
 * bo worker musi mieć tę samą wersję co biblioteka. Zmienna env pozwala wskazać inny adres.
 */
function workerUrl(version: string): string {
  void version; // wersja przydaje się tylko przy debugowaniu niezgodności (ml.getVersion()).
  return process.env.NEXT_PUBLIC_MAPLIBRE_WORKER_URL || "/vendor/maplibre/maplibre-gl-worker.mjs";
}

/** Dynamiczny import tylko w przeglądarce (MapLibre potrzebuje window i WebGL). Jeden raz na kartę. */
export function loadMaplibre(): Promise<Maplibre> {
  if (!mlPromise) {
    mlPromise = import("maplibre-gl")
      .then((ml) => {
        ml.setWorkerUrl(workerUrl(ml.getVersion()));
        return ml;
      })
      .catch((e) => {
        mlPromise = null; // pozwól spróbować ponownie przy następnym montażu
        throw e;
      });
  }
  return mlPromise;
}

export interface CreateMapOptions {
  interactive: boolean;
  center?: [number, number];
  zoom?: number;
  /** Róg atrybucji (domyślnie prawy górny). Pasek trasy: lewy dolny — prototyp nie ma tam „i” nad nazwą obiektu. */
  attribution?: "top-right" | "bottom-left";
}

/**
 * Tworzy mapę w naszym stylu. Zwraca null, gdy przeglądarka nie da kontekstu WebGL
 * (konstruktor rzuca GPUInitializationError) — wtedy zostaje ciemne tło kontenera
 * i aplikacja działa dalej bez mapy.
 */
export function createSgMap(ml: Maplibre, container: HTMLElement, opts: CreateMapOptions): MlMap | null {
  let map: MlMap;
  try {
    map = new ml.Map({
      container,
      style: sgMapStyle(),
      center: opts.center ?? INITIAL_VIEW.center,
      zoom: opts.zoom ?? INITIAL_VIEW.zoom,
      interactive: opts.interactive,
      attributionControl: false,
      // Mapa płaska jak w prototypie: bez obrotu i pochylenia.
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      maxPitch: 0,
      renderWorldCopies: false,
    });
  } catch (e) {
    console.warn("[SPORTGRID] Mapa niedostępna (brak WebGL?)", e);
    return null;
  }
  if (opts.interactive) {
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
  }
  // Atrybucja OSM/OpenFreeMap jest wymagana licencją — kompaktowa (domyślnie w prawym górnym rogu).
  const attrib = new ml.AttributionControl({ compact: true });
  map.addControl(attrib, opts.attribution ?? "top-right");
  map.once("load", () => {
    // Tryb compact startuje rozwinięty i zwija się dopiero po przeciągnięciu mapy;
    // zwijamy od razu, żeby tekst nie zasłaniał prototypowego kadru (ikona "i" zostaje).
    const el = container.querySelector(".maplibregl-ctrl-attrib");
    el?.classList.remove("maplibregl-compact-show");
    el?.removeAttribute("open");
  });
  // Błędy kafli/sieci nie mogą wywrócić aplikacji — tylko log.
  map.on("error", (ev) => console.warn("[SPORTGRID] Błąd mapy", ev.error));
  return map;
}

/** Klasy Tailwind przyciemniające kontrolkę atrybucji (domyślnie jest biała). */
// Przycisk "i" to czarna ikona SVG na tle przycisku: tło #EAEAE8 + invert(1) daje
// białe "i" na #151517 (kolor paska), a opacity 0.6 wycisza je jak etykiety mapy —
// biały krążek nad paskiem wyszukiwania wybijał się, a prototyp nie ma tam niczego.
// Przy wstawce górnej (standalone) „i” schodzi pod pasek wyszukiwania (--sg-top + 52 px): sam spadek
// o --sg-sat kładł je POD pasek (TopBar zaczyna się na sat + 6 px) i licencja mapy była nieosiągalna.
// min(sat·1000, …) = 0 w karcie Safari (sat = 0), więc tam układ zostaje 1:1 z prototypem.
export const ATTRIB_CLASSES =
  "[&_.maplibregl-ctrl-top-right]:!top-[min(calc(var(--sg-sat,0px)*1000),calc(var(--sg-top,56px)+52px))] [&_.maplibregl-ctrl-attrib]:!bg-[#151517] [&_.maplibregl-ctrl-attrib]:!text-[#A1A1AA] [&_.maplibregl-ctrl-attrib_a]:!text-[#A1A1AA] [&_.maplibregl-ctrl-attrib-button]:!bg-[#EAEAE8] [&_.maplibregl-ctrl-attrib-button]:invert [&_.maplibregl-ctrl-attrib.maplibregl-compact:not(.maplibregl-compact-show)]:opacity-60";
