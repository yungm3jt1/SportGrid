import type { ReactNode } from "react";
import type { BookingStatus, DoorState, FacilityStatus, Severity } from "@/lib/client";
import { cn } from "./cn";

export type Tone = "neutral" | "brand" | "ok" | "warn" | "danger" | "info";

const tones: Record<Tone, string> = {
  neutral: "bg-sunken text-ink-muted border-line",
  brand: "bg-brand-soft text-brand-ink border-brand/20",
  ok: "bg-ok-soft text-ok border-ok/20",
  warn: "bg-warn-soft text-warn border-warn/25",
  danger: "bg-danger-soft text-danger border-danger/20",
  info: "bg-info-soft text-info border-info/20",
};

/**
 * Status = kolor + kropka + etykieta tekstowa (nigdy sam kolor).
 * `wrap` — długa etykieta (np. stan wyjścia GPIO) łamie się w wąskim widoku zamiast wypychać stronę poza ekran.
 */
export function Badge({ tone = "neutral", children, className, wrap = false }: { tone?: Tone; children: ReactNode; className?: string; wrap?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 border px-2 py-0.5 text-xs font-medium",
        wrap ? "max-w-full rounded-xl whitespace-normal break-words" : "rounded-full whitespace-nowrap",
        tones[tone],
        className,
      )}
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {children}
    </span>
  );
}

const BOOKING: Record<BookingStatus, [Tone, string]> = {
  HOLD: ["warn", "Czeka na płatność"],
  CONFIRMED: ["ok", "Potwierdzona"],
  CANCELLED: ["neutral", "Anulowana"],
  EXPIRED: ["neutral", "Wygasła"],
  COMPLETED: ["info", "Zakończona"],
};
export const BookingStatusBadge = ({ status }: { status: BookingStatus }) => <Badge tone={BOOKING[status][0]}>{BOOKING[status][1]}</Badge>;

const FACILITY: Record<FacilityStatus, [Tone, string]> = {
  ACTIVE: ["ok", "Czynny"],
  MAINTENANCE: ["warn", "Serwis"],
  DISABLED: ["neutral", "Wyłączony"],
};
export const FacilityStatusBadge = ({ status }: { status: FacilityStatus }) => <Badge tone={FACILITY[status][0]}>{FACILITY[status][1]}</Badge>;

export const OnlineBadge = ({ online }: { online: boolean }) =>
  online ? <Badge tone="ok">Online</Badge> : <Badge tone="danger">Offline</Badge>;

const DOOR: Record<DoorState, [Tone, string]> = {
  OPEN: ["warn", "Otwarte"],
  CLOSED: ["neutral", "Zamknięte"],
  UNKNOWN: ["neutral", "Stan nieznany"],
};
export const DoorBadge = ({ state }: { state: DoorState }) => <Badge tone={DOOR[state][0]}>{DOOR[state][1]}</Badge>;

const SEVERITY: Record<Severity, [Tone, string]> = {
  INFO: ["info", "Info"],
  WARNING: ["warn", "Ostrzeżenie"],
  CRITICAL: ["danger", "Krytyczne"],
};
export const SeverityBadge = ({ severity }: { severity: Severity }) => <Badge tone={SEVERITY[severity][0]}>{SEVERITY[severity][1]}</Badge>;

/** Etykieta danych fikcyjnych — wymagana przez kontrakt §7. */
export const DemoTag = () => <Badge tone="neutral" className="uppercase tracking-wide">Demo</Badge>;
