"use client";

import type { ReactNode } from "react";
import type { FacView } from "@/lib/demo/control/state";
import { sx } from "./sx";

/** Legenda mapy (nagłówek karty „Mapa obiektów”). */
export function MapLegend() {
  const items: [string, string][] = [
    ["background:#46C28E", "Działa"],
    ["background:#E8A33D", "Ostrzeżenie"],
    ["background:#F06363;box-shadow:0 0 0 3px rgba(240,99,99,.22)", "Krytyczny"],
    ["background:transparent;border:1.5px solid #8A8A93;border-radius:2px", "Zamknięty"],
    ["background:transparent;border:1.5px dashed #B4B4BC", "Brak komunikacji"],
  ];
  return (
    <div className="row" style={{ gap: 12, flexWrap: "wrap", fontSize: 11.5, color: "#A1A1AA" }}>
      {items.map(([css, l]) => (
        <span key={l} className="row" style={{ gap: 5 }}>
          <span className="dot" aria-hidden="true" style={sx(css)} />
          {l}
        </span>
      ))}
    </div>
  );
}

const DISTRICTS: [string, string][] = [
  ["Czechów", "left:30%;top:14%"],
  ["Kalinowszczyzna", "left:66%;top:22%"],
  ["LSM", "left:16%;top:47%"],
  ["Czuby", "left:12%;top:72%"],
  ["Śródmieście", "left:53%;top:39%"],
  ["Wrotków", "left:68%;top:68%"],
];

/**
 * DEMO: schematyczna mapa Lublina z obiektami (wspólna dla Centrum dowodzenia i Obiektów → widok mapy).
 * Pozycje x/y w % z danych demo. Znacznik = przycisk (aria-pressed = zaznaczony); panel boczny podaje wywołujący.
 */
export function FacilityMap({ facs, selected, onPick, panel, height = 400 }: { facs: FacView[]; selected: string; onPick: (id: string) => void; panel?: ReactNode; height?: number }) {
  return (
    <div style={{ position: "relative", height, overflow: "hidden", borderRadius: "0 0 8px 8px", background: "#0D0D0F" }}>
      <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, display: "block" }} aria-hidden="true">
        <g stroke="#16161A" strokeWidth={1} vectorEffect="non-scaling-stroke">
          <path
            d="M0 10H100M0 20H100M0 30H100M0 40H100M0 50H100M0 60H100M0 70H100M0 80H100M0 90H100M10 0V100M20 0V100M30 0V100M40 0V100M50 0V100M60 0V100M70 0V100M80 0V100M90 0V100"
            vectorEffect="non-scaling-stroke"
          />
        </g>
        <path d="M14 20 L31 8 L56 5 L79 11 L92 29 L94 55 L86 78 L67 93 L41 95 L20 85 L8 63 L6 39 Z" fill="#111114" stroke="#232328" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <ellipse cx="30" cy="96" rx="11" ry="4.5" fill="#121A23" />
        <path d="M33 100 C38 90 45 82 49 72 S55 60 58 54 S63 42 69 35 S83 26 100 22" fill="none" stroke="#1C2734" strokeWidth={5} vectorEffect="non-scaling-stroke" />
        <g fill="none" stroke="#202026" strokeWidth={2} vectorEffect="non-scaling-stroke">
          <path d="M6 41 L30 41 L50 43 L72 40 L94 36" vectorEffect="non-scaling-stroke" />
          <path d="M10 60 L28 55 L46 49 L52 44" vectorEffect="non-scaling-stroke" />
          <path d="M44 6 L46 28 L50 43 L52 62 L50 94" vectorEffect="non-scaling-stroke" />
          <path d="M52 44 L66 54 L86 66" vectorEffect="non-scaling-stroke" />
          <path d="M20 86 C8 66 6 40 22 18 C40 4 70 4 86 18" stroke="#1A1A1F" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        </g>
      </svg>
      {DISTRICTS.map(([n, pos]) => (
        <span key={n} aria-hidden="true" style={sx("position:absolute;" + pos + ";font-size:10.5px;letter-spacing:.12em;color:#4E4E56;text-transform:uppercase")}>
          {n}
        </span>
      ))}
      <span aria-hidden="true" style={sx("position:absolute;left:20%;top:90%;font-size:10.5px;letter-spacing:.08em;color:#3E4E62")}>
        Zalew Zemborzycki
      </span>
      {facs.map((f) => {
        const sel = selected === f.id;
        return (
          <span key={f.id}>
            <button
              type="button"
              className="mk"
              aria-pressed={sel}
              aria-label={`${f.name}: ${f.stL}`}
              style={sx(f.mk, sel && "outline:2px solid #EDEDEF;outline-offset:3px")}
              onClick={() => onPick(f.id)}
            />
            <span className="mkl" aria-hidden="true" style={sx(f.lbS, sel ? "color:#EDEDEF;font-weight:600" : "color:#A1A1AA")}>
              {f.name}
            </span>
          </span>
        );
      })}
      {panel}
    </div>
  );
}
