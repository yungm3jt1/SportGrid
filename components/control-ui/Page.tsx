"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useControl } from "./ControlStore";
import { DemoTag } from "./Tag";

/**
 * Nagłówek ekranu z projektu: wiersz flex-end/space-between, po lewej <h1 class="ttl"> + opis .mut, po prawej akcje (.row).
 * `crumb` = link powrotu nad tytułem (np. „← Urządzenia”).
 */
export function PageHead({ title, sub, actions, crumb, demo, style }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; crumb?: ReactNode; demo?: boolean; style?: CSSProperties }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap", ...style }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
        {crumb}
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <h1 className="ttl">{title}</h1>
          {demo && <DemoTag />}
        </div>
        {sub && <p className="mut">{sub}</p>}
      </div>
      {actions && (
        <div className="row" style={{ flexWrap: "wrap" }}>
          {actions}
        </div>
      )}
    </div>
  );
}

/** Kolumna ekranu (projekt: display:flex;flex-direction:column;gap:16px). */
export function Screen({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0, ...style }}>{children}</div>;
}

/**
 * Osadzenie istniejących komponentów Tailwind (jasny motyw civic) w CONTROL: tokeny kolorów przemapowane
 * w .sgc-legacy (styles/control.css). Dla ScheduleBoard, AllocationCompare, BenchmarkPanel, ReportView,
 * FacilityWizard, PhotoManager, DeviceControlPanel… — te same komponenty działają bez zmian w /school i /municipal.
 */
export function Legacy({ children, style, className }: { children: ReactNode; style?: CSSProperties; className?: string }) {
  return (
    <div className={"sgc-legacy" + (className ? " " + className : "")} style={style}>
      {children}
    </div>
  );
}

/** Tymczasowa zawartość ekranu (fundament) — do zastąpienia przez grupę ekranów wskazaną w planie. */
export function Placeholder({ title, sub, group, children }: { title: string; sub?: ReactNode; group: string; children?: ReactNode }) {
  return (
    <Screen>
      <PageHead title={title} sub={sub} />
      <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="lbl">Ekran w budowie</span>
        <p className="mut" style={{ fontSize: 12.5 }}>
          Ekran zostanie przeniesiony 1:1 z projektu SPORTGRID CONTROL ({group}).
        </p>
      </div>
      {children}
    </Screen>
  );
}

/** Ustawia document.title ekranu (strony są komponentami klienta, bez metadata). */
export function useScreenTitle(title: string) {
  const prev = useRef<string | null>(null);
  useEffect(() => {
    prev.current = document.title;
    document.title = `${title} · SPORTGRID CONTROL`;
    return () => {
      if (prev.current) document.title = prev.current;
    };
  }, [title]);
}

/** Region ogłoszeń dla czytników (zmiany statusów poleceń itp.). */
export function LiveRegion({ children, assertive }: { children: ReactNode; assertive?: boolean }) {
  return (
    <span className="sgc-sr" aria-live={assertive ? "assertive" : "polite"} role={assertive ? "alert" : "status"}>
      {children}
    </span>
  );
}

/** Toast projektu (role=status, znika po 3,8 s) — renderowany raz w powłoce. */
export function Toast() {
  const { state } = useControl();
  return (
    <div role="status" aria-live="polite" className="sgc-toast">
      {state.toast}
    </div>
  );
}
