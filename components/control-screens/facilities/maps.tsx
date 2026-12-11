"use client";

/**
 * DEMO: schematy mapy Lublina używane w Obiektach (widok „Mapa”, Main.dc.html 816–826) i w kreatorze
 * (krok 1 „Lokalizacja na mapie”, 1081–1085). Inne niż mapa Centrum dowodzenia (bez siatki i dzielnic) — 1:1 z projektu.
 */
import type { CSSProperties, ReactNode } from "react";
import { sx } from "@/components/control-ui";
import type { FacView } from "@/lib/demo/control/state";

const OUTLINE = "M14 20 L31 8 L56 5 L79 11 L92 29 L94 55 L86 78 L67 93 L41 95 L20 85 L8 63 L6 39 Z";
const RIVER = "M33 100 C38 90 45 82 49 72 S55 60 58 54 S63 42 69 35 S83 26 100 22";

/** Mapa obiektów (Obiekty → Mapa): obrys, zalew, rzeka, 4 drogi i znaczniki z etykietami. */
export function FacilitiesMap({ facs, selected, onPick, style }: { facs: FacView[]; selected: string; onPick: (id: string) => void; style?: CSSProperties }) {
  return (
    <div className="card" style={{ ...sx("flex:999 1 560px;position:relative;height:520px;overflow:hidden;background:#0D0D0F"), ...style }}>
      <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={sx("position:absolute;inset:0")} aria-hidden="true">
        <path d={OUTLINE} fill="#111114" stroke="#232328" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <ellipse cx="30" cy="96" rx="11" ry="4.5" fill="#121A23" />
        <path d={RIVER} fill="none" stroke="#1C2734" strokeWidth={5} vectorEffect="non-scaling-stroke" />
        <g fill="none" stroke="#202026" strokeWidth={2}>
          <path d="M6 41 L30 41 L50 43 L72 40 L94 36" vectorEffect="non-scaling-stroke" />
          <path d="M10 60 L28 55 L46 49 L52 44" vectorEffect="non-scaling-stroke" />
          <path d="M44 6 L46 28 L50 43 L52 62 L50 94" vectorEffect="non-scaling-stroke" />
          <path d="M52 44 L66 54 L86 66" vectorEffect="non-scaling-stroke" />
        </g>
      </svg>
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
    </div>
  );
}

/** Mała mapa kreatora (rzeka 4 px, 2 drogi, bez zalewu) z pinezką; `children` = nakładka (przycisk geokodowania). */
export function WizardMap({ pinned, children }: { pinned: boolean; children?: ReactNode }) {
  return (
    <div style={sx("position:relative;height:240px;background:#0D0D0F")}>
      <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={sx("position:absolute;inset:0")} aria-hidden="true">
        <path d={OUTLINE} fill="#111114" stroke="#232328" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <path d={RIVER} fill="none" stroke="#1C2734" strokeWidth={4} vectorEffect="non-scaling-stroke" />
        <g fill="none" stroke="#202026" strokeWidth={2}>
          <path d="M6 41 L30 41 L50 43 L72 40 L94 36" vectorEffect="non-scaling-stroke" />
          <path d="M44 6 L46 28 L50 43 L52 62 L50 94" vectorEffect="non-scaling-stroke" />
        </g>
      </svg>
      <span
        aria-hidden="true"
        style={sx(
          "position:absolute;width:14px;height:14px;border-radius:50%;background:#EDEDEF;border:3px solid #0A0A0B;transform:translate(-50%,-50%);box-shadow:0 0 0 4px rgba(237,237,239,.18)",
          pinned ? "left:47%;top:44%" : "left:-100px;top:0",
        )}
      />
      {children}
    </div>
  );
}
