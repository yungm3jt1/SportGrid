"use client";

// Pasek trasy w arkuszu obiektu (390×224): druga, NIEinteraktywna instancja MapLibre
// w tym samym stylu. W prototypie była to kopia SVG mapy z innym viewBox;
// tu osobna mała mapa, bo główna jest wtedy przykryta pełnym arkuszem.

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Map as MlMap } from "maplibre-gl";
import { useCatalog } from "@/lib/client/catalog";
import { DEMO_USER_LOCATION } from "@/lib/demo/location";
import { formatWalkDistance, formatWalkDuration } from "@/lib/demo/route";
import { ATTRIB_CLASSES, createSgMap, loadMaplibre, type Maplibre } from "./style";
import { boundsOf, prefersReducedMotion, type LngLatTuple } from "./camera";
import { MarkerPortal } from "./Pins";
import { addRouteLayers, animateRouteDraw, getWalkRoute, setRouteData, type RouteLayerIds, type WalkRoute } from "./route";

export interface RouteBandProps {
  facilityId: string;
  /** Tekst pigułki, np. "16 min pieszo · 1,3 km". Domyślnie liczony z pobranej trasy. */
  walkLabel?: string;
  /** Pozycja użytkownika [lng, lat]. Domyślnie stały punkt demo. */
  user?: LngLatTuple;
  /** Zmiana wartości odtwarza rysowanie trasy (np. state.routeNonce po "Pokaż trasę"). */
  replayKey?: number;
}

// Prototyp: animation: sg-draw 1000ms cubic-bezier(0.3, 0.7, 0.2, 1) 240ms both.
const DRAW_MS = 1000;
const DRAW_DELAY_MS = 240;

// Osobne id warstw — to inna mapa, ale czytelniej w devtools.
const bandIds: RouteLayerIds = { source: "sg-band-route", casing: "sg-band-casing", line: "sg-band-line" };

// DEMO: stała lokalizacja użytkownika (lib/demo/location).
const DEFAULT_USER: LngLatTuple = [DEMO_USER_LOCATION.lng, DEMO_USER_LOCATION.lat];

/**
 * Kadr paska. Prototyp: bz = min(0.74, 150/dy, 280/dx) — odcinek użytkownik–obiekt
 * mieści się w 280×150 px na środku paska 390×224. Odpowiada to paddingowi
 * (390−280)/2 = 55 px z boków i (224−150)/2 = 37 px góra/dół.
 */
const BAND_PADDING = { top: 37, bottom: 37, left: 55, right: 55 };
const BAND_MAX_ZOOM = 15.5;
/** Prototyp rysował pasek tym samym SVG co mapę, w skali bz (maks. 0.74): obwódka 7.4 px, linia 3.3 px. */
const BAND_STROKE_SCALE = 0.74;
/**
 * Druga mapa (nowy kontekst WebGL, parsowanie stylu, workery) to 50–150 ms pracy głównego wątku na iPhonie.
 * Pasek montuje się razem z odsłonięciem obiektu, gdy arkusz jedzie 96 → pełny (480 ms), a kamera
 * głównej mapy kończy lot — tworzymy ją więc po wjeździe arkusza, w chwili bezczynności.
 * Pudełko ma stałe 224 px i tło mapy, więc nic nie skacze.
 */
const BAND_DEFER_MS = 480;
const BAND_IDLE_TIMEOUT_MS = 300;

/** Uruchamia `cb` po wjeździe arkusza i w wolnej chwili przeglądarki; zwraca anulowanie. */
function afterSheetSettles(cb: () => void): () => void {
  let idle: number | undefined;
  const t = setTimeout(() => {
    if ("requestIdleCallback" in window) idle = window.requestIdleCallback(cb, { timeout: BAND_IDLE_TIMEOUT_MS });
    else cb();
  }, BAND_DEFER_MS);
  return () => {
    clearTimeout(t);
    if (idle !== undefined) window.cancelIdleCallback(idle);
  };
}

export function RouteBand({ facilityId, walkLabel, user = DEFAULT_USER, replayKey = 0 }: RouteBandProps) {
  const catalog = useCatalog();
  const coords = catalog.data?.facilityById.get(facilityId)?.coordinates ?? null;
  const destLng = coords?.lng;
  const destLat = coords?.lat;
  const [userLng, userLat] = user;

  const containerRef = useRef<HTMLDivElement>(null);
  const [inst, setInst] = useState<{ ml: Maplibre; map: MlMap } | null>(null);
  const [styleReady, setStyleReady] = useState(false);
  const [route, setRoute] = useState<WalkRoute | null>(null);
  // Moment gotowości mapy (load) = start osi czasu animacji (opóźnienie 240 ms liczone od niego).
  // Liczone od montażu linia bywała od razu cała narysowana, gdy tworzenie mapy trwało ponad 1,2 s.
  const readyAtRef = useRef(0);

  // ── Mapa: tworzona, gdy znamy obiekt; usuwana przy odmontowaniu ────────────
  useEffect(() => {
    const el = containerRef.current;
    if (!el || destLng === undefined || destLat === undefined) return;
    const dest: LngLatTuple = [destLng, destLat];
    const from: LngLatTuple = [userLng, userLat];
    let cancelled = false;
    let map: MlMap | null = null;
    const cancelDefer = afterSheetSettles(() => {
      loadMaplibre()
        .then((ml) => {
          if (cancelled) return;
          map = createSgMap(ml, el, { interactive: false, attribution: "bottom-left" });
          if (!map) return; // brak WebGL — zostaje ciemne tło paska
          const m = map;
          // Kadr od razu (bez animacji) na odcinek użytkownik–obiekt.
          m.fitBounds(boundsOf([from, dest]), { padding: BAND_PADDING, maxZoom: BAND_MAX_ZOOM, duration: 0 });
          m.once("load", () => {
            if (cancelled) return;
            addRouteLayers(m, bandIds, { transitions: false, visible: true, scale: BAND_STROKE_SCALE });
            readyAtRef.current = performance.now();
            setStyleReady(true);
          });
          setInst({ ml, map: m });
        })
        .catch((e: unknown) => console.warn("[SPORTGRID] Nie udało się wczytać MapLibre", e));
    });
    return () => {
      cancelled = true;
      cancelDefer();
      map?.remove();
      setInst(null);
      setStyleReady(false);
    };
    // Nowy obiekt / nowa pozycja = nowa mapa (pasek montuje się z ekranem obiektu).
  }, [destLng, destLat, userLng, userLat]);

  // ── Trasa ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (destLng === undefined || destLat === undefined) return;
    const ctrl = new AbortController();
    setRoute(null);
    getWalkRoute([userLng, userLat], [destLng, destLat], ctrl.signal)
      .then((r) => {
        if (!ctrl.signal.aborted) setRoute(r);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [destLng, destLat, userLng, userLat]);

  const replayRef = useRef(replayKey);
  useEffect(() => {
    const map = inst?.map;
    if (!map || !styleReady || !route) return;
    setRouteData(map, bandIds, route.coordinates);
    // Odtworzenie (replayKey) zaczyna oś czasu od teraz; pierwsze rysowanie — od gotowości mapy.
    const startedAt = replayRef.current === replayKey ? readyAtRef.current : performance.now();
    replayRef.current = replayKey;
    return animateRouteDraw(map, bandIds, {
      durationMs: DRAW_MS,
      delayMs: DRAW_DELAY_MS,
      reduced: prefersReducedMotion(),
      startedAt,
    });
  }, [inst, styleReady, route, replayKey]);

  const label = walkLabel ?? (route ? `${formatWalkDuration(route.durationS)} pieszo · ${formatWalkDistance(route.distanceM)}` : null);

  return (
    <div className="relative isolate h-[224px] overflow-hidden bg-[#0C0C0E]">
      {/* Pozycjonuje zewnętrzny div — maplibre-gl.css nadpisuje `absolute` kontenera mapy na `relative`. */}
      <div role="img" aria-label="Trasa piesza do obiektu" className={`absolute inset-0 ${ATTRIB_CLASSES}`}>
        <div ref={containerRef} className="h-full w-full" />
        {inst && destLng !== undefined && destLat !== undefined ? (
          <>
            {/* Kropka użytkownika — ta sama co na mapie głównej, bez pingu. */}
            <MarkerPortal ml={inst.ml} map={inst.map} at={user}>
              <div
                aria-hidden="true"
                className="absolute left-0 top-0 -ml-[8px] -mt-[8px] box-border h-[16px] w-[16px] rounded-full border-[3px] border-sg-text bg-sg-loc shadow-[0_0_0_6px_rgba(91,155,255,0.22)]"
              />
            </MarkerPortal>
            {/* Cel: biała kropka 22px z ciemnym środkiem 8px. */}
            <MarkerPortal ml={inst.ml} map={inst.map} at={[destLng, destLat]}>
              <div
                aria-hidden="true"
                className="absolute left-0 top-0 -ml-[11px] -mt-[11px] flex h-[22px] w-[22px] items-center justify-center rounded-full bg-sg-text shadow-[0_2px_8px_rgba(0,0,0,0.6)]"
              >
                <span className="h-[8px] w-[8px] rounded-full bg-sg-canvas" />
              </div>
            </MarkerPortal>
          </>
        ) : null}
      </div>
      {label ? (
        <span className="absolute bottom-[12px] right-[16px] flex h-[26px] items-center rounded-[6px] bg-sg-surface-2 px-[8px] text-[12px] font-[600] shadow-[0_0_0_1px_#3A3A3F]">
          {label}
        </span>
      ) : null}
    </div>
  );
}
