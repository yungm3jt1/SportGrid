"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "../ui/cn";
import { loadLeaflet, type LeafletNS, type LMap, type LMarker } from "./leaflet";

export interface MapPoint {
  id: string;
  lat: number;
  lng: number;
  /** krótki tekst na znaczniku, np. cena lub „3 wolne” */
  label: string;
  /** pełny opis dla czytnika ekranu */
  title: string;
  state: "free" | "none" | "closed";
  alert?: boolean;
}

/** Kafelki OpenStreetMap (bez klucza API; zasady: https://operations.osmfoundation.org/policies/tiles/). */
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">Współtwórcy OpenStreetMap</a>';
const CLUSTER_PX = 46;

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * Interaktywna mapa obiektów (Leaflet + kafelki OpenStreetMap, wyciszone filtrem CSS).
 * - klik znacznika → onSelect(id); zmiana `selectedId` z listy → przybliżenie do obiektu,
 * - proste klastrowanie znaczników leżących bliżej niż 46 px (klik klastra przybliża),
 * - gdy kafelki są niedostępne (offline), znaczniki nadal działają na neutralnym tle i pokazujemy komunikat.
 */
export function FacilityMap({
  points,
  selectedId,
  onSelect,
  className,
  ariaLabel = "Mapa obiektów",
  theme = "light",
  userLocation,
}: {
  points: MapPoint[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  className?: string;
  ariaLabel?: string;
  theme?: "light" | "dark";
  userLocation?: { lat: number; lng: number } | null;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const L = useRef<LeafletNS | null>(null);
  const layers = useRef<LMarker[]>([]);
  const fitted = useRef<string | null>(null);
  const userMoved = useRef(false);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [ready, setReady] = useState(false);
  const [tilesFailed, setTilesFailed] = useState(false);
  const [libError, setLibError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(0);
  // licznik zmian rozmiaru — mapa ukryta (tryb listy) ma rozmiar 0; dopasowanie do znaczników dopiero, gdy jest widoczna
  const [sizeTick, setSizeTick] = useState(0);

  // inicjalizacja mapy (raz)
  useEffect(() => {
    let cancelled = false;
    loadLeaflet()
      .then((lf) => {
        if (cancelled || !el.current || map.current) return;
        L.current = lf;
        const m = lf.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: true, zoomSnap: 0.5 });
        lf.control.zoom({ position: "bottomright", zoomInTitle: "Przybliż", zoomOutTitle: "Oddal" }).addTo(m);
        m.setView([51.24, 22.56], 12);
        let errors = 0;
        const tiles = lf.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 19, className: theme === "dark" ? "sg-tiles-dark" : "sg-tiles" });
        tiles.on("tileerror", () => {
          errors += 1;
          if (errors >= 4) setTilesFailed(true);
        });
        tiles.on("tileload", () => setTilesFailed(false));
        tiles.addTo(m);
        m.on("zoomend", () => setZoom(m.getZoom()));
        m.on("dragstart", () => (userMoved.current = true));
        map.current = m;
        setZoom(m.getZoom());
        setReady(true);
      })
      .catch((e: Error) => !cancelled && setLibError(e.message));
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // motyw ustalany przy montażu
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // rozmiar kontenera zmienia się przy przełączaniu lista/mapa i zmianie układu
  useEffect(() => {
    if (!ready || !el.current) return;
    const ro = new ResizeObserver(() => {
      map.current?.invalidateSize();
      setSizeTick((t) => t + 1);
    });
    ro.observe(el.current);
    return () => ro.disconnect();
  }, [ready]);

  // znaczniki + klastry
  useEffect(() => {
    const m = map.current;
    const lf = L.current;
    if (!ready || !m || !lf) return;
    for (const l of layers.current) l.remove();
    layers.current = [];

    const valid = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    const visible = (el.current?.clientWidth ?? 0) > 0 && (el.current?.clientHeight ?? 0) > 0;
    if (!visible) return;
    // dopasowanie do znaczników przy pierwszym pokazaniu i po każdej zmianie rozmiaru — dopóki użytkownik sam nie przesunie mapy
    const size = `${el.current!.clientWidth}x${el.current!.clientHeight}`;
    if (valid.length && !userMoved.current && fitted.current !== size) {
      const pad = Math.min(56, Math.round(el.current!.clientWidth / 8));
      m.invalidateSize();
      m.fitBounds(
        valid.map((p) => [p.lat, p.lng]),
        { padding: [pad, pad], maxZoom: 14, animate: false },
      );
      fitted.current = size;
    }

    // grupowanie w przestrzeni ekranu dla bieżącego przybliżenia
    const groups: MapPoint[][] = [];
    for (const p of valid) {
      const pt = m.latLngToLayerPoint([p.lat, p.lng]);
      const g = groups.find((gr) => {
        const q = m.latLngToLayerPoint([gr[0].lat, gr[0].lng]);
        return Math.hypot(q.x - pt.x, q.y - pt.y) < CLUSTER_PX;
      });
      if (g && !g.some((x) => x.id === selectedId) && p.id !== selectedId) g.push(p);
      else groups.push([p]);
    }

    for (const g of groups) {
      if (g.length > 1) {
        const lat = g.reduce((a, p) => a + p.lat, 0) / g.length;
        const lng = g.reduce((a, p) => a + p.lng, 0) / g.length;
        const icon = lf.divIcon({
          className: "sg-marker",
          iconSize: null,
          html: `<div class="sg-cluster" role="button" aria-label="${g.length} obiekty w tym miejscu — przybliż">${g.length}</div>`,
        });
        const mk = lf.marker([lat, lng], { icon, keyboard: true, title: `${g.length} obiekty` });
        mk.on("click", () => m.fitBounds(g.map((p) => [p.lat, p.lng]), { padding: [80, 80], maxZoom: 16 }));
        mk.addTo(m);
        layers.current.push(mk);
        continue;
      }
      const p = g[0];
      const sel = p.id === selectedId;
      const icon = lf.divIcon({
        className: "sg-marker",
        iconSize: null,
        html: `<div class="sg-pin" data-state="${p.state}" data-selected="${sel}" data-alert="${!!p.alert}"><span class="sg-dot"></span>${escapeHtml(p.label)}</div>`,
      });
      const mk = lf.marker([p.lat, p.lng], { icon, keyboard: true, title: p.title, alt: p.title, riseOnHover: true });
      mk.setZIndexOffset(sel ? 1000 : p.state === "free" ? 100 : 0);
      mk.on("click", () => onSelectRef.current?.(p.id));
      mk.addTo(m);
      layers.current.push(mk);
    }

    if (userLocation) {
      const me = lf.marker([userLocation.lat, userLocation.lng], {
        icon: lf.divIcon({
          className: "sg-marker",
          iconSize: null,
          html: '<div style="transform:translate(-50%,-50%);width:16px;height:16px;border-radius:999px;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 6px rgb(37 99 235 / .2)"></div>',
        }),
        title: "Twoja lokalizacja",
        interactive: false,
      });
      me.addTo(m);
      layers.current.push(me);
    }
  }, [points, selectedId, ready, zoom, userLocation, sizeTick]);

  // wybór z listy → przybliż do obiektu
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !selectedId || !(el.current?.clientWidth ?? 0)) return;
    const p = points.find((x) => x.id === selectedId);
    if (p) m.flyTo([p.lat, p.lng], Math.min(Math.max(m.getZoom(), 12.5), 13.5), { duration: 0.6 });
    // tylko przy zmianie wyboru
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, ready]);

  return (
    <div className={cn("sg-map relative isolate overflow-hidden bg-[#e9e6de]", className)}>
      <div ref={el} className="absolute inset-0" role="application" aria-label={ariaLabel} />
      {!ready && !libError && (
        <div className="absolute inset-0 grid place-items-center text-sm text-ink-muted" role="status">
          Ładowanie mapy…
        </div>
      )}
      {libError && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-ink-muted" role="status">
          Mapa jest chwilowo niedostępna. Lista obiektów działa normalnie.
        </div>
      )}
      {tilesFailed && (
        <p className="absolute left-3 top-3 z-[500] max-w-[70%] rounded-md bg-surface/95 px-3 py-1.5 text-xs text-ink shadow-card">
          Brak podkładu mapy (offline) — lokalizacje obiektów nadal działają.
        </p>
      )}
    </div>
  );
}
