"use client";

// Pinezki obiektów i kropka użytkownika jako markery MapLibre.
// Marker MapLibre to zwykły element DOM przesuwany przez bibliotekę razem z mapą;
// zawartość renderujemy Reactem przez createPortal, więc wygląd zostaje w JSX/Tailwind.
// Zysk względem prototypu: markery mają stały rozmiar ekranowy bez sztuczki scale(1/zoom).
// Markery DOM dostają tylko pinezki z tekstem, który musi być ostry (pigułki z ceną, obiekt na szczególe);
// kropki home i pozostałe wyniki rysuje WebGL (facilityLayers.ts) — razem najwyżej ~15 markerów.

import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { prefersReducedMotion } from "./camera";
import { createPortal } from "react-dom";
import type { Map as MlMap, Marker } from "maplibre-gl";
import type { Maplibre } from "./style";
import type { LngLatTuple } from "./camera";
import type { MapPin } from "../state/selectors";

/**
 * Pinezka gotowa do narysowania — kształt MapPin z state/selectors (mapPins),
 * gdzie siedzi cała logika "co widać na którym ekranie" z prototypu.
 */
export type PinData = MapPin;

/**
 * Tworzy marker o zerowym rozmiarze zakotwiczony w punkcie i zwraca jego element,
 * do którego robimy portal. Zero rozmiaru = punkt mapy to dokładnie (0,0) elementu,
 * a przesunięcia (kropka po lewej, etykieta po prawej) robi już nasza zawartość.
 */
function useMapMarker(ml: Maplibre, map: MlMap, lngLat: LngLatTuple): HTMLDivElement | null {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const [lng, lat] = lngLat;
  // Pozycja startowa przez ref: marker tworzymy raz na mapę, a ruch obsługuje drugi efekt.
  const startRef = useRef<LngLatTuple>([lng, lat]);

  useEffect(() => {
    const node = document.createElement("div");
    node.style.width = "0";
    node.style.height = "0";
    const marker = new ml.Marker({ element: node, anchor: "center" }).setLngLat(startRef.current).addTo(map);
    markerRef.current = marker;
    setEl(node);
    return () => {
      marker.remove();
      markerRef.current = null;
      setEl(null);
    };
  }, [ml, map]);

  useEffect(() => {
    markerRef.current?.setLngLat([lng, lat]);
  }, [lng, lat]);

  return el;
}

/** Kontener portalu. Dla czytelności JSX: <MarkerPortal ...>{zawartość}</MarkerPortal>. */
export function MarkerPortal({ ml, map, at, children }: { ml: Maplibre; map: MlMap; at: LngLatTuple; children: ReactNode }) {
  const el = useMapMarker(ml, map, at);
  return el ? createPortal(children, el) : null;
}

// ── Kropka użytkownika + ping ────────────────────────────────────────────────

/**
 * Niebieska kropka lokalizacji (#5B9BFF, ramka 3px #F5F5F5, halo 6px) i "ping"
 * odtwarzany po każdej zmianie licznika `ping` (przycisk "Pokaż moją lokalizację").
 */
export function UserDot({ ml, map, at, ping }: { ml: Maplibre; map: MlMap; at: LngLatTuple; ping: number }) {
  const [pingOn, setPingOn] = useState(false);

  useEffect(() => {
    if (ping <= 0) return;
    // Ograniczony ruch: bez pingu — statyczny niebieski krążek przez 950 ms zasłaniałby białą obwódkę
    // kropki (błysk zamiast sygnału). Kropka i tak stoi w miejscu i jest widoczna.
    if (prefersReducedMotion()) return;
    // Prototyp: ping widoczny 950 ms (animacja 900 ms), potem element znika z DOM —
    // dzięki temu przy wyłączonych animacjach nie zostaje niebieska plama na kropce.
    setPingOn(true);
    const t = setTimeout(() => setPingOn(false), 950);
    return () => clearTimeout(t);
  }, [ping]);

  return (
    <MarkerPortal ml={ml} map={map} at={at}>
      <div
        aria-hidden="true"
        className="absolute left-0 top-0 -ml-[8px] -mt-[8px] box-border h-[16px] w-[16px] rounded-full border-[3px] border-sg-text bg-sg-loc shadow-[0_0_0_6px_rgba(91,155,255,0.22)]"
      />
      {pingOn ? (
        <div
          key={ping}
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 -ml-[8px] -mt-[8px] h-[16px] w-[16px] animate-[sg-ping_900ms_ease-out_both] rounded-full bg-sg-loc"
        />
      ) : null}
    </MarkerPortal>
  );
}

// ── Pinezki obiektów ─────────────────────────────────────────────────────────

export interface PinsProps {
  ml: Maplibre;
  map: MlMap;
  /** Wszystkie pinezki ekranu — markery DOM powstają tylko dla tych z `dom: true` (i gasnących). */
  pins: PinData[];
  /** Dotknięcie pinezki: skin "home" → otwórz obiekt, "price" → zaznacz wynik; "facility" — nic (jak w prototypie). */
  onTap: (pin: PinData) => void;
}

/** Pinezka, która przestała być DOM-owa, zostaje jeszcze tyle, ile trwa jej wygaszenie (opacity 250 ms). */
const FADE_OUT_MS = 300;

/**
 * Markery DOM: bieżące `dom` + te, które właśnie z DOM wypadły (renderowane jako niewidoczne do końca
 * wygaszenia). Bez tego zmiana ekranu ucinałaby pigułki zamiast je wygaszać jak w prototypie.
 */
function useDomPins(pins: PinData[]): PinData[] {
  const last = useRef(new Map<string, PinData>());
  const [fading, setFading] = useState<Map<string, PinData>>(() => new Map());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const now = new Map(pins.filter((p) => p.dom).map((p) => [p.id, p]));
    const leaving = [...last.current.values()].filter((p) => !now.has(p.id));
    last.current = now;
    const reduced = prefersReducedMotion();
    setFading((prev) => {
      const next = new Map(prev);
      // Wraca do DOM → już nie gaśnie (marker zostaje ten sam, bo klucz = id).
      for (const id of prev.keys()) if (now.has(id)) next.delete(id);
      if (!reduced) for (const p of leaving) next.set(p.id, { ...p, visible: false });
      return next.size === prev.size && [...next.keys()].every((k) => prev.get(k) === next.get(k)) ? prev : next;
    });
    if (reduced) return;
    for (const p of leaving) {
      clearTimeout(timers.current.get(p.id));
      timers.current.set(
        p.id,
        setTimeout(() => {
          timers.current.delete(p.id);
          setFading((m) => {
            if (!m.has(p.id)) return m;
            const n = new Map(m);
            n.delete(p.id);
            return n;
          });
        }, FADE_OUT_MS),
      );
    }
  }, [pins]);

  useEffect(() => {
    const t = timers.current;
    return () => t.forEach((id) => clearTimeout(id));
  }, []);

  const out = pins.filter((p) => p.dom);
  for (const p of fading.values()) if (!out.some((x) => x.id === p.id)) out.push(p);
  return out;
}

export const Pins = memo(function Pins({ ml, map, pins: allPins, onTap }: PinsProps) {
  const pins = useDomPins(allPins);
  // Która pinezka ma etykietę po lewej (prototyp: "flip" dla obiektu po prawej stronie
  // kadru, żeby nazwa nie wychodziła za ekran). Liczymy z realnej pozycji na ekranie.
  const [flipped, setFlipped] = useState<Set<string>>(() => new Set());
  const pinsRef = useRef(pins);
  pinsRef.current = pins;
  const coordsKey = pins.map((p) => `${p.id}@${p.lng},${p.lat}`).join("|");

  useEffect(() => {
    const update = () => {
      const half = map.getContainer().clientWidth / 2;
      const next = new Set<string>();
      for (const p of pinsRef.current) if (map.project([p.lng, p.lat]).x > half) next.add(p.id);
      setFlipped((prev) => (sameSet(prev, next) ? prev : next));
    };
    update();
    // Tylko po zakończeniu ruchu — przełączanie strony w trakcie animacji by migało.
    map.on("moveend", update);
    return () => {
      map.off("moveend", update);
    };
  }, [map, coordsKey]);

  return (
    <>
      {pins.map((p) => (
        <MarkerPortal key={p.id} ml={ml} map={map} at={[p.lng, p.lat]}>
          <Pin pin={p} flip={p.skin === "home" && flipped.has(p.id)} onTap={onTap} />
        </MarkerPortal>
      ))}
    </>
  );
});

function sameSet(a: Set<string>, b: Set<string>) {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

// Pigułka z prototypu: height 28px; padding 0 9px; radius 6px; 13px/600; bez cienia tekstu.
const PILL = "flex h-[28px] items-center rounded-[6px] px-[9px] text-[13px] font-[600] [text-shadow:none]";
const PILL_ON = "bg-sg-text text-sg-canvas shadow-[0_2px_10px_rgba(0,0,0,0.6)]";
const PILL_OFF = "bg-sg-surface-2 text-sg-text shadow-[0_0_0_1px_#3A3A3F,0_2px_8px_rgba(0,0,0,0.6)]";

interface PinProps {
  pin: PinData;
  flip: boolean;
  onTap: (pin: PinData) => void;
}

/** Re-render tylko przy zmianie tego, co pinezka rysuje — nie przy każdej zmianie stanu aplikacji. */
const samePin = (a: PinProps, b: PinProps) =>
  a.flip === b.flip &&
  a.onTap === b.onTap &&
  a.pin.id === b.pin.id &&
  a.pin.visible === b.pin.visible &&
  a.pin.selected === b.pin.selected &&
  a.pin.label === b.pin.label &&
  a.pin.skin === b.pin.skin &&
  a.pin.aria === b.pin.aria;

const Pin = memo(function Pin({ pin, flip, onTap }: PinProps) {
  // Skórki z prototypu: home = kropka + nazwa; price = pigułka (biała gdy zaznaczona);
  // facility = biała pigułka z nazwą na ekranach szczegółu.
  const dot = pin.skin === "home";
  const skin = dot ? "" : `${PILL} ${pin.skin === "facility" || pin.selected ? PILL_ON : PILL_OFF}`;
  // Nowy marker startuje niewidoczny i w następnej klatce dostaje opacity 1 — pojawia się przejściem 250 ms
  // jak w prototypie (tam pinezki istniały zawsze i tylko zmieniały widoczność).
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const show = pin.visible && entered;

  // Przesunięcie względem punktu: z kropką punkt = środek kropki (11px), bez — środek pigułki.
  const shift = dot ? (flip ? "translate(calc(-100% + 11px), -50%)" : "translate(-11px, -50%)") : "translate(-50%, -50%)";

  return (
    // Przesunięcie trzymamy na wrapperze, a nie na <button>: globalne :active scale(0.97)
    // nadpisałoby transform przycisku i pinezka "skakałaby" przy dotknięciu (błąd prototypu).
    <div className="absolute left-0 top-0" style={{ transform: shift }}>
      <button
        type="button"
        aria-label={pin.aria}
        aria-hidden={!show}
        tabIndex={show ? 0 : -1}
        onClick={() => onTap(pin)}
        // touch-action: manipulation — stuknięcie w pinezkę nie zaczyna podwójnego stuknięcia (zoom).
        className="flex h-[44px] touch-manipulation items-center gap-[7px] whitespace-nowrap border-0 bg-transparent p-0 text-[12px] font-[600] text-sg-text [text-shadow:0_1px_3px_#09090B,0_0_8px_#09090B]"
        // Dynamiczne: widoczność i kierunek. Transition inline, bo prototyp nadpisuje nim globalną listę
        // przejść przycisków: opacity 250 ms + transform 120 ms (bez tego ugięcie przy dotyku przyskakuje).
        style={{
          flexDirection: flip ? "row-reverse" : "row",
          opacity: show ? 1 : 0,
          pointerEvents: show ? "auto" : "none",
          transition: "opacity 250ms ease, transform 120ms ease",
        }}
      >
        {dot ? (
          <span
            aria-hidden="true"
            className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-sg-text shadow-[0_2px_8px_rgba(0,0,0,0.6)]"
          >
            <span className="h-[8px] w-[8px] rounded-full bg-sg-canvas" />
          </span>
        ) : null}
        <span className={skin}>{pin.label}</span>
      </button>
    </div>
  );
}, samePin);
