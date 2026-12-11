"use client";

import { useState, type ReactNode } from "react";
import { formatDateTime, isApiError, userMessage } from "@/lib/client";
import { Badge, type Tone } from "../ui/Badge";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import type { CommandStatus, ControlCommand, ControlOutput, RunResult } from "./controlApi";

/** „hh:mm:ss (x s temu)” liczone względem zegara SERWERA (zegar demo może różnić się od ściennego). */
export function ago(iso: string | null | undefined, serverNowMs: number): string {
  if (!iso) return "nigdy";
  const s = Math.round((serverNowMs - Date.parse(iso)) / 1000);
  const t = timeSec(iso);
  if (s < 0) return t;
  if (s < 60) return `${t} (${s} s temu)`;
  if (s < 3600) return `${t} (${Math.floor(s / 60)} min temu)`;
  return formatDateTime(iso);
}

const secFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit", second: "2-digit" });
export const timeSec = (iso: string) => secFmt.format(new Date(iso));

/** Plakietka źródła firmware'u: emulator testowy nigdy nie może udawać fizycznej płytki. */
export function HardwareTag({ firmwareVersion }: { firmwareVersion: string | null }) {
  if (firmwareVersion?.startsWith("emu-")) return <Badge tone="warn">EMULATOR</Badge>;
  return <Badge tone="info">ESP32</Badge>;
}

export function ConnectivityBadge({ online }: { online: boolean }) {
  return online ? <Badge tone="ok">Online</Badge> : <Badge tone="danger">Offline</Badge>;
}

/** Stan wyjścia zgłoszony przez ESP32 — to tylko odczyt pinu GPIO, nie weryfikacja urządzenia wykonawczego. */
export function reportedLabel(o: Pick<ControlOutput, "kind" | "reportedState">): string {
  const s = o.reportedState;
  if (!s) return "brak raportu";
  if (o.kind === "LIGHT") return s === "ON" ? "Włączone (ON)" : s === "OFF" ? "Wyłączone (OFF)" : "Nieznany";
  return s === "UNLOCKED" ? "Zwolniony (UNLOCKED)" : s === "LOCKED" ? "Zablokowany (LOCKED)" : "Nieznany";
}

export function reportedTone(s: string | null): Tone {
  if (s === "ON" || s === "UNLOCKED") return "warn";
  if (s === "OFF" || s === "LOCKED") return "neutral";
  return "neutral";
}

const STATUS: Record<CommandStatus, [Tone, string]> = {
  REQUESTED: ["info", "Oczekuje na urządzenie"],
  DELIVERED: ["info", "Dostarczono — czeka na potwierdzenie"],
  ACKED: ["ok", "Potwierdzone przez ESP32"],
  FAILED: ["danger", "Błąd wykonania"],
  EXPIRED: ["danger", "Wygasło — brak potwierdzenia"],
};

/** Etykieta statusu polecenia — wyłącznie z wartości serwera (bez optymistycznego sukcesu). */
export function commandStatusText(c: Pick<ControlCommand, "status" | "reason">): string {
  const base = STATUS[c.status][1];
  if (c.status === "FAILED") return `${base}: ${reasonText(c.reason)}`;
  if (c.status === "EXPIRED") return `${base} (${reasonText(c.reason)})`;
  return base;
}

export function CommandStatusBadge({ command, short }: { command: Pick<ControlCommand, "status" | "reason">; short?: boolean }) {
  return <Badge tone={STATUS[command.status][0]}>{short ? STATUS[command.status][1] : commandStatusText(command)}</Badge>;
}

const RUN: Record<RunResult, [Tone, string]> = {
  PENDING: ["info", "W toku"],
  ACKED: ["ok", "Potwierdzone przez ESP32"],
  FAILED: ["danger", "Błąd"],
  EXPIRED: ["danger", "Wygasło"],
  SKIPPED: ["neutral", "Pominięto"],
};
export function RunResultBadge({ result, reason }: { result: RunResult; reason?: string | null }) {
  return (
    <Badge tone={RUN[result][0]}>
      {RUN[result][1]}
      {reason ? `: ${reasonText(reason)}` : ""}
    </Badge>
  );
}

/** Kody powodów z backendu/firmware'u → polski opis; kod zostaje w nawiasie, żeby dało się go znaleźć w logu szeregowym. */
const REASONS: Record<string, string> = {
  NOT_DELIVERED_BEFORE_TTL: "urządzenie nie pobrało polecenia przed upływem czasu",
  NO_ACK_BEFORE_TTL: "brak potwierdzenia ESP32 przed upływem czasu",
  ACK_AFTER_TTL: "potwierdzenie przyszło po czasie",
  UNSUPPORTED_COMMAND: "firmware nie obsługuje polecenia",
  UNKNOWN_OUTPUT: "ESP32 nie zna tego wyjścia",
  GPIO_NOT_ALLOWED: "pin GPIO niedozwolony na tej płytce",
  TTL_EXPIRED_ON_DEVICE: "polecenie przeterminowane po stronie ESP32",
  READBACK_MISMATCH: "odczyt pinu po zapisie nie zgadza się z poleceniem",
  SERVO_NOT_ATTACHED: "serwo nie jest skonfigurowane",
  CONFIG_MISMATCH: "ESP32 ma inną konfigurację GPIO (pobiera nową)",
  COMMAND_IN_PROGRESS: "inne polecenie dla tego wyjścia jest w toku",
  ALREADY_OFF: "wyjście już było wyłączone",
  ALREADY_ON: "światło już było włączone",
  ACTIVE_BOOKING: "trwa aktywna rezerwacja",
  GPIO_CONFLICT: "konflikt numerów GPIO",
  GPIO_RESERVED: "GPIO 6–11 są zarezerwowane dla pamięci flash",
  GPIO_INPUT_ONLY: "GPIO 34–39 na ESP32 są tylko wejściami (brak wyjścia i pull-upu)",
  KEY_TAKEN: "klucz wyjścia jest już zajęty",
  WRONG_ACTION_FOR_KIND: "polecenie nie pasuje do rodzaju wyjścia",
  OUTPUT_DISABLED: "wyjście jest wyłączone w konfiguracji",
  NOT_HTTP_POLL: "urządzenie nie jest typu ESP32/HTTP_POLL",
  DEVICE_OFFLINE: "urządzenie offline",
};
export function reasonText(code: string | null | undefined): string {
  if (!code) return "brak szczegółów";
  const key = code.split(":")[0];
  return REASONS[key] ? `${REASONS[key]} (${code})` : code;
}

/** Komunikat błędu API wzbogacony o `details.reason` — operator widzi DLACZEGO, nie tylko kod HTTP. */
export function apiErrorText(e: unknown): string {
  if (!isApiError(e) && e instanceof Error && e.message) return e.message;
  const base = userMessage(e);
  if (isApiError(e)) {
    if (e.status === 0) return "Brak połączenia z serwerem — polecenie mogło nie dotrzeć. Ponów (ten sam identyfikator żądania, bez ryzyka dubla).";
    const r = e.details?.reason;
    if (typeof r === "string") return `${base} — ${reasonText(r)}`;
  }
  return base;
}

export function ErrorLine({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-md border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-ink">
      {apiErrorText(error)}
    </p>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  return (
    <label className={cn("flex items-start gap-2.5 text-[15px]", disabled && "opacity-60")}>
      <input type="checkbox" className="mt-1 size-4 accent-brand" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <span className="block text-sm text-ink-muted">{hint}</span>}
      </span>
    </label>
  );
}

/** Mały pole liczbowe (tabele konfiguracji) — z etykietą dla czytników ekranu. */
export function NumInput({ label, value, onChange, min, max, step, className, disabled }: { label: string; value: number | ""; onChange: (v: number | "") => void; min?: number; max?: number; step?: number; className?: string; disabled?: boolean }) {
  return (
    <label className={cn("block text-xs text-ink-muted", className)}>
      {label}
      <input
        type="number"
        inputMode="numeric"
        className="mt-1 h-9 w-full rounded-md border border-line-strong bg-surface px-2 text-sm text-ink tabular disabled:bg-sunken"
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
      />
    </label>
  );
}

export function TxtInput({ label, value, onChange, className, disabled, placeholder, pattern }: { label: string; value: string; onChange: (v: string) => void; className?: string; disabled?: boolean; placeholder?: string; pattern?: string }) {
  return (
    <label className={cn("block text-xs text-ink-muted", className)}>
      {label}
      <input
        className="mt-1 h-9 w-full rounded-md border border-line-strong bg-surface px-2 text-sm text-ink disabled:bg-sunken"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        pattern={pattern}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

/** Pole z sekretem do skopiowania (token, config.h). Schowek może być zablokowany — wtedy tekst jest zaznaczalny ręcznie. */
export function CopyBox({ label, value, multiline, testId }: { label: string; value: string; multiline?: boolean; testId?: string }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{label}</span>
        <CopyButton value={value} />
      </div>
      {multiline ? (
        <pre data-testid={testId} className="overflow-x-auto rounded-md border border-line bg-sunken p-3 font-mono text-xs select-all">
          {value}
        </pre>
      ) : (
        <code data-testid={testId} className="block break-all rounded-md border border-line bg-sunken p-3 font-mono text-sm select-all">
          {value}
        </code>
      )}
    </div>
  );
}

function CopyButton({ value }: { value: string }) {
  const [state, setState] = useState<"" | "ok" | "err">("");
  return (
    <span className="flex items-center gap-2">
      <span aria-live="polite" className="text-xs text-ink-muted">
        {state === "ok" ? "Skopiowano" : state === "err" ? "Schowek niedostępny — zaznacz tekst ręcznie" : ""}
      </span>
      <Button
        size="sm"
        variant="secondary"
        onClick={() =>
          navigator.clipboard
            ?.writeText(value)
            .then(() => setState("ok"))
            .catch(() => setState("err")) ?? setState("err")
        }
      >
        Kopiuj
      </Button>
    </span>
  );
}
