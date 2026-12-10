/**
 * Minimalny, typowany dostęp do Leaflet 1.9.4 (BSD-2) z /public/vendor/leaflet — bez zmian w root package.json.
 * Ładowany leniwie tylko na stronach z mapą.
 */
export interface LatLng {
  lat: number;
  lng: number;
}
export interface LPoint {
  x: number;
  y: number;
}
export interface LLayer {
  addTo(m: LMap): LLayer;
  remove(): void;
  on(ev: string, fn: (e: unknown) => void): LLayer;
}
export interface LMarker extends LLayer {
  setIcon(icon: unknown): LMarker;
  setZIndexOffset(n: number): LMarker;
  getLatLng(): LatLng;
}
export interface LMap {
  setView(c: [number, number], z: number, o?: { animate?: boolean }): LMap;
  flyTo(c: [number, number], z?: number, o?: { duration?: number }): LMap;
  fitBounds(b: [number, number][], o?: { padding?: [number, number]; maxZoom?: number; animate?: boolean }): LMap;
  getZoom(): number;
  latLngToLayerPoint(c: [number, number]): LPoint;
  on(ev: string, fn: (e: unknown) => void): LMap;
  off(ev: string, fn?: (e: unknown) => void): LMap;
  invalidateSize(): LMap;
  remove(): void;
}
export interface LeafletNS {
  map(el: HTMLElement, o?: Record<string, unknown>): LMap;
  tileLayer(url: string, o?: Record<string, unknown>): LLayer;
  marker(c: [number, number], o?: Record<string, unknown>): LMarker;
  divIcon(o: { html: string; className?: string; iconSize?: [number, number] | null; iconAnchor?: [number, number] }): unknown;
  control: { zoom(o?: Record<string, unknown>): { addTo(m: LMap): void } };
}

declare global {
  interface Window {
    L?: LeafletNS;
  }
}

let loading: Promise<LeafletNS> | null = null;

export function loadLeaflet(): Promise<LeafletNS> {
  if (typeof window === "undefined") return Promise.reject(new Error("SSR"));
  if (window.L) return Promise.resolve(window.L);
  loading ??= new Promise<LeafletNS>((resolve, reject) => {
    if (!document.querySelector('link[data-leaflet]')) {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "/vendor/leaflet/leaflet.css";
      css.dataset.leaflet = "1";
      document.head.appendChild(css);
    }
    const s = document.createElement("script");
    s.src = "/vendor/leaflet/leaflet.js";
    s.async = true;
    s.onload = () => (window.L ? resolve(window.L) : reject(new Error("Leaflet nie załadował się")));
    s.onerror = () => {
      loading = null;
      reject(new Error("Nie udało się wczytać biblioteki mapy"));
    };
    document.head.appendChild(s);
  });
  return loading;
}
