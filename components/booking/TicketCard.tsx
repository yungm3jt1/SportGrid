import type { ReactNode } from "react";
import { formatDateTime, formatLongDay, formatRange, type Facility, type Ticket } from "@/lib/client";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";

/**
 * Bilet. Kod pokazywany tylko właścicielowi (GET /bookings/:id/ticket egzekwuje to po stronie serwera).
 * QR pominięty świadomie: brak biblioteki w zależnościach, a kod tekstowy wystarcza obsłudze (plan B).
 */
export function TicketCard({
  ticket,
  facility,
  startAt,
  endAt,
  partySize,
  active,
  children,
}: {
  ticket: Ticket;
  facility: Pick<Facility, "name" | "addressLabel" | "zones">;
  startAt: string;
  endAt: string;
  partySize: number;
  /** liczone z zegara serwera przez rodzica */
  active: boolean;
  children?: ReactNode;
}) {
  const zones = facility.zones.filter((z) => ticket.authorizedZoneIds.includes(z.id));

  return (
    <Card className="overflow-hidden" data-testid="ticket">
      <div className="bg-brand px-5 pb-5 pt-4 text-white">
        <div className="flex items-center justify-between gap-2 text-xs uppercase tracking-wider opacity-85">
          <span>Bilet wstępu · SportGrid</span>
          <span>{partySize} os.</span>
        </div>
        <p className="mt-3 text-sm opacity-90">{formatLongDay(startAt)}</p>
        <p className="text-3xl font-semibold tabular leading-tight">{formatRange(startAt, endAt)}</p>
        <p className="mt-1 font-medium">{facility.name}</p>
      </div>
      {/* perforacja biletu */}
      <div aria-hidden="true" className="relative h-5 bg-surface">
        <span className="absolute -left-2.5 top-1/2 size-5 -translate-y-1/2 rounded-full bg-canvas" />
        <span className="absolute -right-2.5 top-1/2 size-5 -translate-y-1/2 rounded-full bg-canvas" />
        <span className="absolute inset-x-4 top-1/2 border-t-2 border-dashed border-line" />
      </div>
      <div className="space-y-4 px-4 pb-4 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          {active ? <Badge tone="ok">Aktywny teraz</Badge> : <Badge tone="neutral">Ważny od {formatDateTime(ticket.validFrom)}</Badge>}
        </div>

        <div className="rounded-lg bg-sunken px-4 py-4 text-center">
          <p className="text-xs uppercase tracking-wider text-ink-muted">Kod do okazania obsłudze</p>
          <p className="mt-1.5 select-all break-all font-mono text-[28px] font-semibold leading-tight tracking-[0.18em] text-ink" data-testid="ticket-code">
            {ticket.code}
          </p>
        </div>

        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-ink-muted">Ważność</dt>
          <dd className="tabular">
            {formatDateTime(ticket.validFrom)} – {formatDateTime(ticket.validUntil)}
          </dd>
          <dt className="text-ink-muted">Adres</dt>
          <dd>{facility.addressLabel}</dd>
          <dt className="text-ink-muted">Dostęp do</dt>
          <dd>{zones.length ? zones.map((z) => z.name).join(", ") : "—"}</dd>
        </dl>
        <p className="text-xs text-ink-muted">Bilet otwiera tylko wymienione strefy tego obiektu — nie resztę szkoły ani inne obiekty.</p>

        {children}
      </div>
    </Card>
  );
}
