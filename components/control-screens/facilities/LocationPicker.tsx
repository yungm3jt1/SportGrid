"use client";

/**
 * Wybór lokalizacji obiektu na prawdziwej mapie (MapLibre + kafle OpenFreeMap, ten sam ciemny styl co aplikacja).
 * Kliknięcie mapy lub przeciągnięcie pinezki ustawia współrzędne; „Znajdź adres” geokoduje adres przez
 * OpenStreetMap Nominatim (ograniczone do Lublina). Istniejące obiekty z bazy są pokazane jako kropki dla kontekstu.
 */
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Map as MlMap, Marker } from "maplibre-gl";
import { Btn, sx } from "@/components/control-ui";
import { createSgMap, loadMaplibre } from "@/components/resident-app/map/style";
import { loadCatalog } from "@/lib/client/catalog";

/** „51,2338” → 51.2338 (kreator trzyma współrzędne jako tekst z przecinkiem). */
const parse = (s: string) => {
  const n = Number(String(s).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const fmt = (n: number) => n.toFixed(5).replace(".", ",");

export function LocationPicker({
  pinned,
  lat,
  lng,
  addr,
  onPick,
}: {
  pinned: boolean;
  lat: string;
  lng: string;
  addr: string;
  onPick: (lat: string, lng: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const pin = useRef<Marker | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const [failed, setFailed] = useState(false);
  const [geo, setGeo] = useState<"" | "busy" | "none" | "error">("");

  // mapa + kropki istniejących obiektów
  useEffect(() => {
    let cancelled = false;
    const dots: Marker[] = [];
    void loadMaplibre()
      .then(async (ml) => {
        if (cancelled || !box.current || mapRef.current) return;
        const map = createSgMap(ml, box.current, { interactive: true, zoom: 12 });
        if (!map) return setFailed(true);
        map.addControl(new ml.NavigationControl({ showCompass: false }), "bottom-right");
        map.getCanvas().style.cursor = "crosshair";
        map.on("click", (e) => pickRef.current(fmt(e.lngLat.lat), fmt(e.lngLat.lng)));
        mapRef.current = map;
        try {
          const cat = await loadCatalog();
          if (cancelled) return;
          for (const f of cat.facilities) {
            if (!f.coordinates) continue;
            const el = document.createElement("span");
            el.title = f.name;
            Object.assign(el.style, { width: "7px", height: "7px", borderRadius: "50%", background: "#5A5A62", border: "1px solid #0A0A0B", pointerEvents: "none" });
            dots.push(new ml.Marker({ element: el }).setLngLat([f.coordinates.lng, f.coordinates.lat]).addTo(map));
          }
        } catch {
          /* kropki kontekstowe są opcjonalne */
        }
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      dots.forEach((d) => d.remove());
      pin.current?.remove();
      pin.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // pinezka podąża za stanem kreatora
  useEffect(() => {
    const la = parse(lat);
    const ln = parse(lng);
    const map = mapRef.current;
    if (!map) return;
    if (!pinned || la == null || ln == null) {
      pin.current?.remove();
      pin.current = null;
      return;
    }
    void loadMaplibre().then((ml) => {
      if (!pin.current) {
        const el = document.createElement("span");
        Object.assign(el.style, { width: "16px", height: "16px", borderRadius: "50%", background: "#EDEDEF", border: "3px solid #0A0A0B", boxShadow: "0 0 0 5px rgba(237,237,239,.22)", cursor: "grab" });
        el.setAttribute("aria-label", "Lokalizacja obiektu (przeciągnij, aby poprawić)");
        pin.current = new ml.Marker({ element: el, draggable: true }).setLngLat([ln, la]).addTo(map);
        pin.current.on("dragend", () => {
          const p = pin.current!.getLngLat();
          pickRef.current(fmt(p.lat), fmt(p.lng));
        });
      } else {
        pin.current.setLngLat([ln, la]);
      }
      map.easeTo({ center: [ln, la], zoom: Math.max(map.getZoom(), 15), duration: 400 });
    });
  }, [pinned, lat, lng]);

  async function geocode() {
    if (!addr.trim()) return setGeo("none");
    setGeo("busy");
    try {
      const q = /lublin/i.test(addr) ? addr : `${addr}, Lublin`;
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=pl&viewbox=22.45,51.30,22.68,51.18&bounded=1&q=${encodeURIComponent(q)}`;
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      const items = (await res.json()) as { lat: string; lon: string }[];
      if (!items.length) return setGeo("none");
      setGeo("");
      onPick(fmt(Number(items[0].lat)), fmt(Number(items[0].lon)));
    } catch {
      setGeo("error");
    }
  }

  return (
    <div style={sx("position:relative;height:300px;background:#0C0C0E")}>
      <div ref={box} style={sx("position:absolute;inset:0")} role="region" aria-label="Mapa — kliknij, aby wskazać lokalizację obiektu" />
      <div style={sx("position:absolute;left:10px;top:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;z-index:2;max-width:calc(100% - 60px)")}>
        <Btn size="sm" onClick={() => void geocode()} disabledReason={geo === "busy" ? "Szukam adresu…" : undefined}>
          {geo === "busy" ? "Szukam…" : "Znajdź adres na mapie"}
        </Btn>
        <span role="status" aria-live="polite" style={sx("font-size:11.5px;color:#A1A1AA;background:rgba(12,12,14,.8);padding:3px 7px;border-radius:5px")}>
          {failed
            ? "Mapa niedostępna (brak WebGL)."
            : geo === "none"
              ? "Nie znaleziono adresu — kliknij mapę."
              : geo === "error"
                ? "Wyszukiwarka adresów niedostępna — kliknij mapę."
                : pinned
                  ? "Przeciągnij pinezkę, aby poprawić."
                  : "Albo kliknij miejsce na mapie."}
        </span>
      </div>
    </div>
  );
}
