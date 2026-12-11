"use client";

/** Wspólne elementy szczegółów urządzenia (demo i fizyczne ESP32) — wygląd 1:1 z projektu (is.device). */
import type { CSSProperties, ReactNode } from "react";
import { sx } from "@/components/control-ui";

export type StepState = "done" | "active" | "fail" | "idle";
export interface StepView {
  l: string;
  sub: string;
  t: string;
  state: StepState;
  /** linia pod kropką „przebyta” (projekt: done && pi > i) */
  lineDone: boolean;
}

const DOT: Record<StepState, string> = {
  fail: "background:#F06363;border-color:#F06363",
  done: "background:#EDEDEF;border-color:#EDEDEF",
  active: "background:#0A0A0B;border-color:#E8A33D",
  idle: "background:#0A0A0B;border-color:#3A3A40",
};
const LBL: Record<StepState, string> = { fail: "color:#F58A8A", done: "color:#EDEDEF", active: "color:#F0B45C", idle: "color:#85858E" };
const SR: Record<StepState, string> = { fail: " — nie nastąpiło", done: " — zakończone", active: " — w toku", idle: " — oczekuje" };

/** „Przebieg polecenia” — pionowy stepper z projektu (lista uporządkowana dla czytników). */
export function Stepper({ steps, title = "Przebieg polecenia" }: { steps: StepView[]; title?: string }) {
  return (
    <div style={sx("display:flex;flex-direction:column;gap:0;padding-top:4px")}>
      <span className="lbl" style={{ marginBottom: 8 }}>
        {title}
      </span>
      <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {steps.map((s, i) => (
          <li key={s.l} style={sx("display:flex;gap:10px")}>
            <div style={sx("display:flex;flex-direction:column;align-items:center;width:12px;flex:none")} aria-hidden="true">
              <span style={sx("width:10px;height:10px;border-radius:50%;border:2px solid;margin-top:3px", DOT[s.state])} />
              {i < steps.length - 1 && <span style={sx("flex:1;width:1px;min-height:18px", s.lineDone ? "background:#5A5A62" : "background:#26262B")} />}
            </div>
            <div style={sx("display:flex;flex-direction:column;padding-bottom:10px;flex:1;min-width:0")}>
              <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
                <span style={sx("font-size:12.5px;font-weight:500", LBL[s.state])}>
                  {s.l}
                  <span className="sgc-sr">{SR[s.state]}</span>
                </span>
                <span className="mono dim" style={{ fontSize: 11 }}>
                  {s.t}
                </span>
              </div>
              <span className="dim" style={{ fontSize: 11.5 }}>
                {s.sub}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Ramka stanu (g2f: „Stan rzeczywisty (pomiar)” / „Żądany stan”). */
export function StateBox({ label, children, style, labelId }: { label: ReactNode; children: ReactNode; style?: CSSProperties; labelId?: string }) {
  return (
    <div style={{ ...sx("border:1px solid #222226;border-radius:6px;padding:9px 10px;display:flex;flex-direction:column;gap:2px;min-width:0"), ...style }}>
      <span className="ks" id={labelId}>
        {label}
      </span>
      {children}
    </div>
  );
}

/** Ramka fazy polecenia (żółta w toku / zielona potwierdzona / czerwona błąd). */
export const PHASE_BOX = {
  fail: "color:#F58A8A;border-color:rgba(240,99,99,.4);background:rgba(240,99,99,.08)",
  ok: "color:#6FD3A6;border-color:rgba(70,194,142,.35);background:rgba(70,194,142,.07)",
  wait: "color:#F0B45C;border-color:rgba(232,163,61,.35);background:rgba(232,163,61,.07)",
} as const;

export function PhaseBox({ kind, children }: { kind: keyof typeof PHASE_BOX; children: ReactNode }) {
  return (
    <div role="status" aria-live="polite" style={sx("border:1px solid;border-radius:6px;padding:8px 10px;font-size:12.5px;font-weight:500", PHASE_BOX[kind])}>
      {children}
    </div>
  );
}

/** Kłódka + komunikat „brak sterowania” (offline / krytyczne / tylko odczyt). */
export function NoControl({ children, testId, role }: { children: ReactNode; testId?: string; role?: "alert" | "note" }) {
  return (
    <div data-testid={testId} role={role} style={sx("border:1px solid #2A2A2F;border-radius:6px;padding:10px;font-size:12.5px;color:#C9C9CF;display:flex;gap:8px;align-items:flex-start")}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#A1A1AA" strokeWidth="1.7" strokeLinecap="round" style={sx("flex:none;margin-top:1px")} aria-hidden="true">
        <rect x="5" y="11" width="14" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
      <span>{children}</span>
    </div>
  );
}

/** Ramka „Polecenie nie zostało potwierdzone” (projekt: dd.isFailed). */
export function FailBox({ title, children, action, testId }: { title: ReactNode; children: ReactNode; action?: ReactNode; testId?: string }) {
  return (
    <div role="alert" data-testid={testId} style={sx("display:flex;flex-direction:column;gap:8px;border:1px solid rgba(240,99,99,.4);border-radius:6px;padding:10px;background:rgba(240,99,99,.06)")}>
      <span style={sx("font-size:12.5px;color:#F58A8A;font-weight:500")}>{title}</span>
      <span style={sx("font-size:12px;color:#C9C9CF")}>{children}</span>
      {action}
    </div>
  );
}

/** Dwukolumnowy układ szczegółów (lewa 999 1 520px, prawa 1 1 340px). */
export function TwoCol({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <div style={sx("display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start")}>
      <div style={sx("flex:999 1 520px;min-width:0;display:flex;flex-direction:column;gap:16px")}>{left}</div>
      <div style={sx("flex:1 1 340px;min-width:0;display:flex;flex-direction:column;gap:16px")}>{right}</div>
    </div>
  );
}
