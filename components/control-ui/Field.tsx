"use client";

import { useId, type CSSProperties, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cx } from "./sx";

/** Tekst tylko dla czytników ekranu (ukryte etykiety projektu, np. „Szukaj obiektu”). */
export function SrOnly({ children, as: Tag = "span", htmlFor }: { children: ReactNode; as?: "span" | "label"; htmlFor?: string }) {
  return Tag === "label" ? (
    <label className="sgc-sr" htmlFor={htmlFor}>
      {children}
    </label>
  ) : (
    <span className="sgc-sr">{children}</span>
  );
}

/** Przełącznik (.tg) jako role=switch. Kolory z projektu: wł. #EDEDEF / gałka #0A0A0B, wył. #2E2E33 / #8A8A93. */
export function Toggle({ on, onChange, label, disabled, title }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; title?: string }) {
  return (
    <button
      type="button"
      className="tg"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      title={title}
      style={on ? { background: "#EDEDEF", justifyContent: "flex-end" } : { background: "#2E2E33", justifyContent: "flex-start" }}
      onClick={() => onChange(!on)}
    >
      <span style={{ background: on ? "#0A0A0B" : "#8A8A93" }} />
    </button>
  );
}

/** Pole kontrolki formularza: .fld + etykieta .fl powiązana z kontrolką; opcjonalna podpowiedź i błąd (role=alert). */
export function Field({
  label,
  hint,
  error,
  children,
  style,
  labelRight,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** render-prop: dostaje id do podpięcia (id + aria-describedby) */
  children: (p: { id: string; describedBy?: string; invalid: boolean }) => ReactNode;
  style?: CSSProperties;
  /** treść po prawej stronie etykiety (np. jednostka lub stan „Nieznane”) */
  labelRight?: ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-h` : undefined;
  const errId = error ? `${id}-e` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="fld" style={style}>
      {labelRight ? (
        <div className="row" style={{ justifyContent: "space-between" }}>
          <label className="fl" htmlFor={id}>
            {label}
          </label>
          {labelRight}
        </div>
      ) : (
        <label className="fl" htmlFor={id}>
          {label}
        </label>
      )}
      {children({ id, describedBy, invalid: !!error })}
      {hint && (
        <span id={hintId} className="dim" style={{ fontSize: 11.5 }}>
          {hint}
        </span>
      )}
      {error && (
        <span id={errId} role="alert" style={{ fontSize: 11.5, color: "#F58A8A" }}>
          {error}
        </span>
      )}
    </div>
  );
}

/** Pole tekstowe projektu (.in). */
export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx("in", className)} {...rest} />;
}

/** Lista wyboru projektu (select.in). */
export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cx("in", className)} {...rest} />;
}

/** Pole wielowierszowe projektu (textarea.in). */
export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx("in", className)} {...rest} />;
}

/** Kafelek wyboru (.opt) — np. typ obiektu, protokół; aria-pressed. `on` daje styl zaznaczenia z projektu. */
export function Opt({ on, onClick, children, style, disabled, title }: { on?: boolean; onClick?: () => void; children: ReactNode; style?: CSSProperties; disabled?: boolean; title?: string }) {
  return (
    <button
      type="button"
      className="opt"
      aria-pressed={on}
      disabled={disabled}
      title={title}
      onClick={onClick}
      style={{ ...(on ? { borderColor: "#EDEDEF", background: "#1A1A1E", color: "#EDEDEF" } : null), ...style }}
    >
      {children}
    </button>
  );
}

/** Pole wyboru (.cb) jako role=checkbox na kafelku — styl zaznaczenia z projektu (infrastruktura, udogodnienia). */
export function CheckTile({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="opt"
      role="checkbox"
      aria-checked={on}
      onClick={() => onChange(!on)}
      style={on ? { borderColor: "#5A5A62", background: "#18181B", color: "#EDEDEF" } : { color: "#8A8A93" }}
    >
      <span className="cb" aria-hidden="true" style={on ? { background: "#EDEDEF", borderColor: "#EDEDEF" } : undefined} />
      {children}
    </button>
  );
}
