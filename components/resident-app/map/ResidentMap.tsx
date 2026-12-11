"use client";

// Mapa pod arkuszem — JEDNA trwała instancja MapLibre na całą aplikację.
// ResidentApp renderuje <ResidentMap/> raz; ekran zmienia tylko kamerę, pinezki i trasę,
// więc mapa nie przeładowuje kafli przy przejściach (jak warstwa SVG w prototypie).
//
// Komponent dostaje wszystko przez propsy i jest w memo: nie czyta kontekstu aplikacji, więc pisanie
// w wyszukiwarce, toast czy przewijanie galerii nie przerysowują mapy ani pinezek (dawniej każda
// łatka stanu renderowała mapę i wszystkie markery — także w trakcie animacji arkusza i kamery).

import "maplibre-gl/dist/maplibre-gl.css";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Map as MlMap, MapMouseEvent } from "maplibre-gl";
import { plural } from "@/lib/client";
import { DEMO_USER_LOCATION } from "@/lib/demo/location";
import { usePageResume } from "@/components/pwa/usePageResume";
import type { Screen } from "../state/types";
import { ATTRIB_CLASSES, createSgMap, loadMaplibre, type Maplibre } from "./style";
import { CAMERA_MS, cameraFor, easeSg, prefersReducedMotion, type LngLatTuple } from "./camera";
import { Pins, UserDot, type PinData } from "./Pins";
import { addRouteLayers, animateRouteDraw, getWalkRoute, mainRouteIds, setRouteData, setRouteOpacity } from "./route";
import {
  addFacilityLayers,
  clusterExpansionZoom,
  hitFacility,
  setFacilityData,
  setHomeVisible,
  setRestVisible,
  type FacilityPoint,
} from "./facilityLayers";

export interface ResidentMapProps {
  /** Pinezki ekranu (selektor mapPins) — tablica stabilna, dopóki nic widocznego się nie zmieni. */
  pins: PinData[];
  screen: Screen;
  resultsExpanded: boolean;
  /** Licznik „Pokaż moją lokalizację” (ping kropki). */
  ping: number;
  /** „Pokaż trasę” odtwarza rysowanie trasy. */
  routeNonce: number;
  /** Pełny arkusz zasłania mapę — rysowanie trasy nie ma wtedy sensu. */
  covered: boolean;
  /** Stuknięcie kropki/etykiety na home. */
  onOpenFacility: (id: string) => void;
  /** Stuknięcie pigułki/kropki wyniku. */
  onSelectResult: (id: string) => void;
  /** Pozycja użytkownika [lng, lat]. Domyślnie stały punkt demo. */
  user?: LngLatTuple;
  /** Domyślnie "absolute inset-0" (mapa pod całą ramą telefonu). */
  className?: string;
}

/** Ekrany, na których mapa pokazuje jeden obiekt i trasę do niego. */
const DETAIL: Screen[] = ["facility", "confirmed", "ticket", "gate"];

// Czasy rysowania trasy z prototypu (stroke-dashoffset 900ms cubic-bezier(0.3,0.7,0.2,1) 280ms).
const DRAW_MS = 900;
const DRAW_DELAY_MS = 280;
/** Prototyp: top paska = 56 px; --sg-top bywa większe (Dynamic Island w trybie standalone). */
const PROTO_TOP = 56;
/** Lot kamery do rozpadu klastra — o pół poziomu dalej, żeby kropki od razu stały osobno. */
const CLUSTER_ZOOM_EXTRA = 0.5;
const CLUSTER_ZOOM_MAX = 16;
/** Wjazd arkusza (prototyp: 480 ms) — po nim mapa jest już całkiem zasłonięta. */
const SHEET_MS = 480;
/** Pigułka ceny z prototypu: 28 px wysokości, padding 9 px, tekst 13 px/600 (~7,5 px na znak) + 4 px oddechu. */
const PILL_H = 32;
const pillWidth = (label: string) => label.length * 7.5 + 22;
const NO_COLLISIONS: ReadonlySet<string> = new Set();

/** Piksele „świata” Web Mercator przy danym zoomie (kafel 512 px) — kolizje zależą tylko od zoomu, nie od środka. */
function worldPx(lng: number, lat: number, zoom: number): { x: number; y: number } {
  const size = 512 * 2 ** zoom;
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * size, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size };
}

/**
 * Pigułki z ceną, które na ekranie nachodzą na ważniejszą (zaznaczoną albo bliższą) — chowamy je do kropki WebGL.
 * Przy kilku basenach w jednej dzielnicy pigułki „15 zł” leżały jedna na drugiej i żadnej nie dało się przeczytać.
 * Liczone dla zoomu DOCELOWEGO kadru, więc w trakcie lotu kamery nic już nie przeskakuje.
 */
function collidingPills(pins: PinData[], zoom: number): Set<string> {
  const out = new Set<string>();
  const taken: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const pills = pins.filter((p) => p.dom && p.visible && p.skin === "price").sort((a, b) => a.priority - b.priority);
  for (const p of pills) {
    const c = worldPx(p.lng, p.lat, zoom);
    const w = pillWidth(p.label) / 2;
    const box = { x0: c.x - w, x1: c.x + w, y0: c.y - PILL_H / 2, y1: c.y + PILL_H / 2 };
    const hit = p.priority >= 0 && taken.some((t) => box.x0 < t.x1 && t.x0 < box.x1 && box.y0 < t.y1 && t.y0 < box.y1);
    if (hit) out.add(p.id);
    else taken.push(box);
  }
  return out;
}

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((x) => b.has(x));

// DEMO: lokalizacja użytkownika to stały punkt (lib/demo/location), nie geolokalizacja.
const DEFAULT_USER: LngLatTuple = [DEMO_USER_LOCATION.lng, DEMO_USER_LOCATION.lat];

function ResidentMapImpl({
  pins: rawPins,
  screen,
  resultsExpanded,
  ping,
  routeNonce,
  covered,
  onOpenFacility,
  onSelectResult,
  user = DEFAULT_USER,
  className,
}: ResidentMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const [inst, setInst] = useState<{ ml: Maplibre; map: MlMap } | null>(null);
  /** Styl wczytany — dopiero wtedy wolno dodawać źródła i warstwy. */
  const [styleReady, setStyleReady] = useState(false);
  /** Zmienia się po odtworzeniu kontekstu WebGL — efekty danych odpalają się ponownie. */
  const [glEpoch, setGlEpoch] = useState(0);
  /** Ile pasek u góry leży niżej niż w prototypie (standalone pod Dynamic Island). */
  const [topExtra, setTopExtra] = useState(0);


  // ── Cykl życia mapy ────────────────────────────────────────────────────────
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let cancelled = false;
    let map: MlMap | null = null;
    loadMaplibre()
      .then((ml) => {
        if (cancelled) return;
        map = createSgMap(ml, el, { interactive: true });
        // null = brak WebGL: zostaje ciemne tło kontenera, reszta aplikacji działa.
        if (!map) return;
        const m = map;
        m.once("load", () => {
          if (cancelled) return;
          const reduced = prefersReducedMotion();
          addFacilityLayers(m, { reduced });
          addRouteLayers(m, mainRouteIds, { transitions: !reduced, visible: false });
          setStyleReady(true);
        });
        // iOS zabiera kontekst WebGL przy braku pamięci i po długim pobycie w tle (tryb standalone).
        // MapLibre sam odtwarza styl ze zrzutu; my tylko odświeżamy dane warstw i rozmiar,
        // żeby po powrocie nie została czarna mapa albo stare pinezki.
        m.on("webglcontextrestored", () => {
          if (cancelled) return;
          m.resize();
          setGlEpoch((n) => n + 1);
        });
        setInst({ ml, map: m });
      })
      .catch((e: unknown) => console.warn("[SPORTGRID] Nie udało się wczytać MapLibre", e));
    return () => {
      cancelled = true;
      // remove() zwalnia kontekst WebGL, workery i nasłuchy — bez tego wycieka pamięć GPU.
      map?.remove();
      setInst(null);
      setStyleReady(false);
    };
  }, []);

  // ── Powrót z tła / zmiana rozmiaru: świeży rozmiar mapy i położenie paska u góry ─────────────
  const measureTop = useCallback(() => {
    const h = probeRef.current?.offsetHeight ?? PROTO_TOP;
    setTopExtra(Math.max(0, h - PROTO_TOP));
  }, []);
  useEffect(() => {
    measureTop();
    window.addEventListener("resize", measureTop);
    return () => window.removeEventListener("resize", measureTop);
  }, [measureTop]);
  const mapRef = useRef<MlMap | null>(null);
  mapRef.current = inst?.map ?? null;
  // iOS po wznowieniu aplikacji z ekranu początkowego potrafi zgłosić nieaktualny rozmiar płótna.
  usePageResume(
    useCallback(() => {
      mapRef.current?.resize();
      measureTop();
    }, [measureTop]),
  );

  // ── Interaktywność: przesuwanie tylko gdy mapa jest naprawdę widoczna ─────────
  const interactive = screen === "home" || screen === "results";
  useEffect(() => {
    const map = inst?.map;
    if (!map) return;
    // Opcji `interactive` nie da się zmienić po utworzeniu — włączamy/wyłączamy handlery.
    const handlers = [map.dragPan, map.scrollZoom, map.boxZoom, map.doubleClickZoom, map.touchZoomRotate, map.keyboard];
    for (const h of handlers) {
      if (interactive) h.enable();
      else h.disable();
    }
    if (interactive) {
      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
    }
  }, [inst, interactive]);

  useEffect(() => {
    const map = inst?.map;
    if (!map || !styleReady) return;
    setHomeVisible(map, screen === "home");
    setRestVisible(map, screen === "results");
  }, [inst, styleReady, screen, glEpoch]);

  // Stuknięcie w warstwę: klaster → lot kamery do jego rozpadu, kropka home → obiekt, kropka wyniku → zaznaczenie.
  const tapRef = useRef({ screen, onOpenFacility, onSelectResult });
  tapRef.current = { screen, onOpenFacility, onSelectResult };
  useEffect(() => {
    const map = inst?.map;
    if (!map || !styleReady) return;
    const onClick = (e: MapMouseEvent) => {
      const { screen: s, onOpenFacility: open, onSelectResult: select } = tapRef.current;
      const hit = hitFacility(map, e.point, { home: s === "home", rest: s === "results" });
      if (!hit) return;
      if (hit.type === "home") open(hit.id);
      else if (hit.type === "rest") select(hit.id);
      else {
        clusterExpansionZoom(map, hit.clusterId)
          .then((z) =>
            map.easeTo({
              center: hit.at,
              zoom: Math.min(CLUSTER_ZOOM_MAX, z + CLUSTER_ZOOM_EXTRA),
              duration: prefersReducedMotion() ? 0 : CAMERA_MS,
              easing: easeSg,
              essential: true,
            }),
          )
          .catch(() => undefined);
      }
    };
    // Kursor „rączka” nad klikalnymi kropkami (desktop) — na dotyku bez znaczenia.
    const onMove = (e: MapMouseEvent) => {
      const s = tapRef.current.screen;
      const hit = hitFacility(map, e.point, { home: s === "home", rest: s === "results" });
      map.getCanvas().style.cursor = hit ? "pointer" : "";
    };
    map.on("click", onClick);
    map.on("mousemove", onMove);
    return () => {
      map.off("click", onClick);
      map.off("mousemove", onMove);
    };
  }, [inst, styleReady]);

  // ── Kamera ────────────────────────────────────────────────────────────────
  const visible = rawPins.filter((p) => p.visible);
  const detail = DETAIL.includes(screen);
  // Na szczegółach widoczna jest dokładnie pinezka obiektu (na bilecie/furtce — obiekt rezerwacji).
  const focusPin = detail ? visible.find((p) => p.skin === "facility") : undefined;
  const target = cameraFor({
    screen,
    resultsExpanded,
    points: visible.map((p): LngLatTuple => [p.lng, p.lat]),
    pointsKey: visible.map((p) => p.id).join(","),
    focus: focusPin ? { id: focusPin.id, at: [focusPin.lng, focusPin.lat] } : null,
    user,
    topExtra,
  });
  const targetKey = target?.key ?? null;
  const targetRef = useRef(target);
  targetRef.current = target;
  const firstMoveRef = useRef(true);
  const hasPins = rawPins.length > 0;

  // ── Kolizje pigułek: zoom docelowego kadru przy zmianie ekranu/listy, bieżący po ruchu palcem ─────
  const [collided, setCollided] = useState<ReadonlySet<string>>(NO_COLLISIONS);
  const rawPinsRef = useRef(rawPins);
  rawPinsRef.current = rawPins;
  useEffect(() => {
    const map = inst?.map;
    if (!map) return;
    const apply = (zoom: number) => {
      const next = collidingPills(rawPinsRef.current, zoom);
      setCollided((prev) => (sameSet(prev, next) ? prev : next));
    };
    const t = targetRef.current;
    const planned = t ? map.cameraForBounds(t.bounds, { padding: t.padding, maxZoom: t.maxZoom })?.zoom : undefined;
    apply(planned ?? map.getZoom());
    // Po zakończeniu ruchu (także zoom palcem) — bieżący zoom. Lot kamery kończy się na `planned`, więc bez skoku.
    const onMoveEnd = () => apply(map.getZoom());
    map.on("moveend", onMoveEnd);
    return () => {
      map.off("moveend", onMoveEnd);
    };
  }, [inst, rawPins, targetKey]);
  const pins = useMemo(
    () => (collided.size === 0 ? rawPins : rawPins.map((p) => (collided.has(p.id) ? { ...p, dom: false } : p))),
    [rawPins, collided],
  );

  // ── Obiekty jako warstwy WebGL (kropki, klastry, etykiety, kropki wyników) ────────
  useEffect(() => {
    const map = inst?.map;
    if (!map || !styleReady) return;
    const home: FacilityPoint[] = pins.map((p) => ({ id: p.id, at: [p.lng, p.lat], label: p.name }));
    const rest: FacilityPoint[] = pins
      .filter((p) => p.skin === "price" && p.visible && !p.dom)
      .map((p) => ({ id: p.id, at: [p.lng, p.lat], label: p.name }));
    setFacilityData(map, home, rest);
  }, [inst, styleReady, pins, glEpoch]);

  useEffect(() => {
    const map = inst?.map;
    const t = targetRef.current;
    if (!map || !t || !hasPins) return;
    // Pierwszy kadr bez animacji (mapa dopiero się pojawia); potem 700 ms jak w prototypie.
    const duration = firstMoveRef.current || prefersReducedMotion() ? 0 : CAMERA_MS;
    firstMoveRef.current = false;
    map.fitBounds(t.bounds, {
      padding: t.padding,
      maxZoom: t.maxZoom,
      duration,
      easing: easeSg,
      // linear: true = easeTo (płynne przejście jak transform CSS); domyślne flyTo
      // robiłoby "wyskok" zoomu w trakcie lotu, którego prototyp nie ma.
      linear: true,
      essential: true,
    });
    // targetKey (a nie obiekt target) — ruszamy kamerę tylko przy zmianie kadru.
  }, [inst, targetKey, hasPins]);

  // ── Trasa do pokazywanego obiektu ─────────────────────────────────────────
  const destId = focusPin?.id ?? null;
  const destLng = focusPin?.lng;
  const destLat = focusPin?.lat;
  const [userLng, userLat] = user;
  // Ref, nie zależność efektu: zasłonięcie mapy ma tylko wstrzymać rysowanie, a nie zaczynać trasy od nowa.
  // Wstrzymanie dopiero po wjeździe arkusza (480 ms) — w trakcie wjazdu górę mapy jeszcze widać.
  const coveredRef = useRef(covered);
  useEffect(() => {
    if (!covered) {
      coveredRef.current = false;
      return;
    }
    const t = setTimeout(() => (coveredRef.current = true), SHEET_MS);
    return () => clearTimeout(t);
  }, [covered]);

  useEffect(() => {
    const map = inst?.map;
    if (!map || !styleReady) return;
    if (!destId || destLng === undefined || destLat === undefined) {
      // Wyjście ze szczegółu: linia gaśnie 200 ms, obwódka 300 ms po 300 ms (przejścia warstw).
      setRouteOpacity(map, mainRouteIds, false);
      return;
    }
    const startedAt = performance.now();
    const ctrl = new AbortController();
    let cancelDraw = () => {};
    getWalkRoute([userLng, userLat], [destLng, destLat], ctrl.signal)
      .then((r) => {
        if (ctrl.signal.aborted) return;
        setRouteData(map, mainRouteIds, r.coordinates);
        setRouteOpacity(map, mainRouteIds, true);
        cancelDraw = animateRouteDraw(map, mainRouteIds, {
          durationMs: DRAW_MS,
          delayMs: DRAW_DELAY_MS,
          reduced: prefersReducedMotion(),
          startedAt,
          // Pełny arkusz obiektu zasłania mapę — dalsze klatki gradientu byłyby pracą na nic.
          paused: () => coveredRef.current,
        });
      })
      .catch(() => {});
    return () => {
      ctrl.abort();
      cancelDraw();
    };
    // routeNonce: "Pokaż trasę" odtwarza rysowanie od nowa.
  }, [inst, styleReady, destId, destLng, destLat, userLng, userLat, routeNonce, glEpoch]);

  const onTap = useCallback(
    (p: PinData) => {
      if (p.skin === "home") onOpenFacility(p.id);
      else if (p.skin === "price") onSelectResult(p.id);
      // "facility": brak akcji — prototyp: open = noop na ekranach szczegółu.
    },
    [onOpenFacility, onSelectResult],
  );

  // Opis mapy dla czytnika: kropki WebGL nie są fokusowalne, więc wskazujemy listę jako właściwą ścieżkę.
  const count = screen === "home" || screen === "results" ? visible.length : 0;
  const mapLabel =
    count > 0
      ? `Mapa: ${plural(count, "obiekt", "obiekty", "obiektów")}; ${screen === "results" ? "lista poniżej" : "lista w wyszukiwarce"}`
      : "Mapa obiektów";
  useEffect(() => {
    inst?.map.getCanvas().setAttribute("aria-label", mapLabel);
  }, [inst, mapLabel]);

  return (
    // Ciemne tło (#0C0C0E = grunt mapy) to także fallback, gdy WebGL nie działa.
    // Pozycjonuje ZEWNĘTRZNY div: maplibre-gl.css (poza warstwami CSS) nadaje kontenerowi mapy
    // `position: relative`, co przebija warstwowe `absolute inset-0` Tailwinda 4 i dawało 0 px wysokości.
    // `isolate`: kontrolki MapLibre mają z-index 2 — bez własnego kontekstu nakładania
    // atrybucja przebijała się przez arkusz i nakładki leżące nad mapą.
    <div className={`${className ?? "absolute inset-0"} isolate bg-[#0C0C0E] ${ATTRIB_CLASSES}`}>
      <div ref={containerRef} className="h-full w-full" />
      {/* Sonda --sg-top: zmienne CSS z env() nie dają się odczytać jako liczba, wysokość elementu — tak. */}
      <div ref={probeRef} aria-hidden="true" className="pointer-events-none invisible absolute left-0 top-0 w-0 h-[var(--sg-top,56px)]" />
      {inst ? (
        <>
          {/* Kropka przed pinezkami: markery dodane wcześniej leżą niżej (jak kolejność DOM w prototypie). */}
          <UserDot ml={inst.ml} map={inst.map} at={user} ping={ping} />
          <Pins ml={inst.ml} map={inst.map} pins={pins} onTap={onTap} />
        </>
      ) : null}
    </div>
  );
}

export const ResidentMap = memo(ResidentMapImpl);
