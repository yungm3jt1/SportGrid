"use client";

// Mapa pod arkuszem — JEDNA trwała instancja MapLibre na całą aplikację.
// ResidentApp renderuje <ResidentMap/> raz; ekran zmienia tylko kamerę, pinezki i trasę,
// więc mapa nie przeładowuje kafli przy przejściach (jak warstwa SVG w prototypie).

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MlMap } from "maplibre-gl";
import { DEMO_USER_LOCATION } from "@/lib/demo/location";
import { useResident } from "../state/store";
import { mapPins } from "../state/selectors";
import type { Screen } from "../state/types";
import { ATTRIB_CLASSES, createSgMap, loadMaplibre, type Maplibre } from "./style";
import { CAMERA_MS, cameraFor, easeSg, prefersReducedMotion, type LngLatTuple } from "./camera";
import { Pins, UserDot, type PinData } from "./Pins";
import { addRouteLayers, animateRouteDraw, getWalkRoute, mainRouteIds, setRouteData, setRouteOpacity } from "./route";

export interface ResidentMapProps {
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

// DEMO: lokalizacja użytkownika to stały punkt (lib/demo/location), nie geolokalizacja.
const DEFAULT_USER: LngLatTuple = [DEMO_USER_LOCATION.lng, DEMO_USER_LOCATION.lat];

export function ResidentMap({ user = DEFAULT_USER, className }: ResidentMapProps) {
  const { state, actions, data } = useResident();
  const { screen, resultsExpanded, ping, routeNonce } = state;

  // Cała logika "co widać na którym ekranie" (pins z prototypu) jest w selektorze —
  // tu tylko rysujemy. mapPins liczy też ranking wyników, więc memo na stan+dane.
  const pins = useMemo(() => mapPins(state, data), [state, data]);

  const containerRef = useRef<HTMLDivElement>(null);
  const [inst, setInst] = useState<{ ml: Maplibre; map: MlMap } | null>(null);
  /** Styl wczytany — dopiero wtedy wolno dodawać źródła i warstwy trasy. */
  const [styleReady, setStyleReady] = useState(false);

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
        m.getCanvas().setAttribute("aria-label", "Mapa obiektów");
        m.once("load", () => {
          if (cancelled) return;
          addRouteLayers(m, mainRouteIds, { transitions: !prefersReducedMotion(), visible: false });
          setStyleReady(true);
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

  // ── Kamera ────────────────────────────────────────────────────────────────
  const visible = pins.filter((p) => p.visible);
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
  });
  const targetKey = target?.key ?? null;
  const targetRef = useRef(target);
  targetRef.current = target;
  const firstMoveRef = useRef(true);
  const hasPins = pins.length > 0;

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
        });
      })
      .catch(() => {});
    return () => {
      ctrl.abort();
      cancelDraw();
    };
    // routeNonce: "Pokaż trasę" odtwarza rysowanie od nowa.
  }, [inst, styleReady, destId, destLng, destLat, userLng, userLat, routeNonce]);

  const onTap = (p: PinData) => {
    if (p.skin === "home") actions.openFacility(p.id, "home");
    else if (p.skin === "price") actions.selectResult(p.id);
    // "facility": brak akcji — prototyp: open = noop na ekranach szczegółu.
  };

  return (
    // Ciemne tło (#0C0C0E = grunt mapy) to także fallback, gdy WebGL nie działa.
    // Pozycjonuje ZEWNĘTRZNY div: maplibre-gl.css (poza warstwami CSS) nadaje kontenerowi mapy
    // `position: relative`, co przebija warstwowe `absolute inset-0` Tailwinda 4 i dawało 0 px wysokości.
    // `isolate`: kontrolki MapLibre mają z-index 2 — bez własnego kontekstu nakładania
    // atrybucja przebijała się przez arkusz i nakładki leżące nad mapą.
    <div className={`${className ?? "absolute inset-0"} isolate bg-[#0C0C0E] ${ATTRIB_CLASSES}`}>
      <div ref={containerRef} className="h-full w-full" />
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
