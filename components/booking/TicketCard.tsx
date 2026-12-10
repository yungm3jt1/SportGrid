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
      <div className="bg-brand px-4 py-3 text-white">
        <p className="text-sm opacity-90">{formatLongDay(startAt)}</p>
        <p className="text-2xl font-semibold tabular">{formatRange(startAt, endAt)}</p>
        <p className="mt-0.5 font-medium">{facility.name}</p>
      </div>
      <div className="space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          {active ? <Badge tone="ok">Aktywny teraz</Badge> : <Badge tone="neutral">Ważny od {formatDateTime(ticket.validFrom)}</Badge>}
          <Badge tone="neutral">{partySize} os.</Badge>
        </div>

        <div className="rounded-md border border-dashed border-line-strong bg-sunken px-4 py-3 text-center">
          <p className="text-xs uppercase tracking-wide text-ink-muted">Kod biletu</p>
          <p className="mt-1 select-all font-mono text-2xl font-semibold tracking-widest text-ink" data-testid="ticket-code">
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
