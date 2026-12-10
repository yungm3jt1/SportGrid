"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useRef, useState } from "react";
import { useSession } from "@/components/auth/Session";
import { HoldCountdown } from "@/components/booking/HoldCountdown";
import { TicketCard } from "@/components/booking/TicketCard";
import { UnlockPanel } from "@/components/booking/UnlockPanel";
import { BookingStatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorState, Notice, SkeletonList } from "@/components/ui/States";
import {
  formatDateTime,
  formatLongDay,
  formatPrice,
  formatRange,
  getApi,
  isApiError,
  newRequestId,
  userMessage,
  type Booking,
  type Facility,
  type Resource,
} from "@/lib/client";
import { useCatalog } from "@/lib/client/catalog";
import { useQuery } from "@/lib/client/hooks";

export default function BookingPage() {
  const { id } = useParams<{ id: string }>();
  const catalog = useCatalog();
  const q = useQuery(() => getApi().bookings({ limit: 1000 }).then((r) => r.items.find((b) => b.id === id) ?? null), [id]);

  if (q.loading || catalog.loading) return <SkeletonList rows={3} label="Ładowanie rezerwacji…" />;
  if (q.error || catalog.error) return <ErrorState error={q.error ?? catalog.error} onRetry={() => (q.refetch(), catalog.refetch())} />;
  const booking = q.data;
  const ctx = booking ? catalog.data!.resourceById.get(booking.resourceId) : undefined;
  if (!booking || !ctx)
    return (
      <EmptyState
        title="Nie znaleziono rezerwacji"
        description="Mogła zostać usunięta albo należy do innego konta."
        action={
          <Link href="/app/bookings" className="font-medium text-brand underline">
            Moje rezerwacje
          </Link>
        }
      />
    );

  const update = (b: Booking) => q.setData(() => b);

  return (
    <div className="space-y-4">
      <Link href="/app/bookings" className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">
        ← Moje rezerwacje
      </Link>
      {booking.status === "HOLD" ? (
        <HoldView booking={booking} facility={ctx.facility} resource={ctx.resource} onChange={update} onRefresh={q.refetch} />
      ) : booking.status === "CONFIRMED" ? (
        <ConfirmedView booking={booking} facility={ctx.facility} onChange={update} />
      ) : (
        <ClosedView booking={booking} facility={ctx.facility} />
      )}
    </div>
  );
}

function Summary({ booking, facility, resource }: { booking: Booking; facility: Facility; resource?: Resource }) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-ink-muted">{formatLongDay(booking.startAt)}</p>
          <p className="text-xl font-semibold tabular">{formatRange(booking.startAt, booking.endAt)}</p>
          <p className="font-medium">{facility.name}</p>
          <p className="text-sm text-ink-muted">
            {resource ? `${resource.name} · ` : ""}
            {booking.partySize} os. · {formatPrice(booking.amountGrosze)}
          </p>
        </div>
        <BookingStatusBadge status={booking.status} />
      </div>
    </Card>
  );
}

/** HOLD → płatność mock. Idempotency-Key per próba; po odrzuceniu nowy klucz. */
function HoldView({
  booking,
  facility,
  resource,
  onChange,
  onRefresh,
}: {
  booking: Booking;
  facility: Facility;
  resource: Resource;
  onChange: (b: Booking) => void;
  onRefresh: () => void;
}) {
  const { skewMs } = useSession();
  const [pending, setPending] = useState<"SUCCESS" | "FAILURE" | "cancel" | null>(null);
  const [declined, setDeclined] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [expiredLocally, setExpiredLocally] = useState(false);
  const key = useRef(newRequestId());
  const free = booking.amountGrosze === 0;

  async function pay(result: "SUCCESS" | "FAILURE") {
    if (pending) return;
    setPending(result);
    setError(null);
    setDeclined(false);
    try {
      const res = await getApi().pay(booking.id, result, key.current);
      key.current = newRequestId();
      if (res.booking.status === "HOLD") setDeclined(true);
      onChange(res.booking);
    } catch (e) {
      // błąd sieci: zachowujemy klucz — ponowienie nie utworzy drugiej płatności
      if (isApiError(e) && e.status !== 0) key.current = newRequestId();
      setError(e);
      if (isApiError(e) && (e.status === 410 || e.status === 409)) onRefresh();
    } finally {
      setPending(null);
    }
  }

  async function cancel() {
    setPending("cancel");
    setError(null);
    try {
      const res = await getApi().cancel(booking.id, "Rezygnacja przed płatnością");
      onChange(res.booking);
    } catch (e) {
      setError(e);
    } finally {
      setPending(null);
    }
  }

  const expired = expiredLocally || (isApiError(error) && error.status === 410);

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight">{free ? "Potwierdź rezerwację" : "Opłać rezerwację"}</h1>
      <Summary booking={booking} facility={facility} resource={resource} />
      {booking.holdExpiresAt && <HoldCountdown expiresAt={booking.holdExpiresAt} skewMs={skewMs} onExpire={() => setExpiredLocally(true)} />}

      {expired ? (
        <Notice tone="warn" title="Blokada terminu wygasła">
          Nie zdążyliśmy potwierdzić płatności w ciągu 15 minut, więc termin wrócił do puli.{" "}
          <Link href={`/app/facility/${facility.id}`} className="font-medium underline">
            Wybierz termin ponownie
          </Link>
          .
        </Notice>
      ) : (
        <Card className="space-y-3 p-4">
          {free ? (
            <p className="text-[15px]">Ten obiekt jest bezpłatny — potwierdź rezerwację, aby otrzymać bilet.</p>
          ) : (
            <>
              <p className="text-[15px]">
                Do zapłaty: <strong>{formatPrice(booking.amountGrosze)}</strong>
              </p>
              <p className="text-sm text-ink-muted">
                Płatność jest <strong>symulowana</strong> (mock w środowisku demo) — żadne pieniądze nie są pobierane. Możesz też zasymulować odrzuconą płatność.
              </p>
            </>
          )}
          {declined && (
            <Notice tone="warn" title="Płatność odrzucona (symulacja)">
              Termin nadal jest zablokowany dla Ciebie. Spróbuj ponownie przed upływem czasu.
            </Notice>
          )}
          {error && !expired ? (
            <Notice tone="danger" title="Nie udało się">
              {userMessage(error)}
            </Notice>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button size="lg" className="sm:flex-1" onClick={() => pay("SUCCESS")} loading={pending === "SUCCESS"} disabled={!!pending} data-testid="pay-success">
              {free ? "Potwierdź rezerwację" : `Zapłać ${formatPrice(booking.amountGrosze)} (symulacja)`}
            </Button>
            {!free && (
              <Button size="lg" variant="secondary" onClick={() => pay("FAILURE")} loading={pending === "FAILURE"} disabled={!!pending} data-testid="pay-failure">
                Symuluj odrzucenie
              </Button>
            )}
          </div>
          <Button variant="ghost" size="sm" onClick={cancel} loading={pending === "cancel"} disabled={!!pending}>
            Zrezygnuj i zwolnij termin
          </Button>
        </Card>
      )}
    </>
  );
}

function ConfirmedView({ booking, facility, onChange }: { booking: Booking; facility: Facility; onChange: (b: Booking) => void }) {
  const { serverNow } = useSession();
  const ticket = useQuery(() => getApi().ticket(booking.id), [booking.id]);
  const now = serverNow();
  const t = ticket.data;
  const active = t ? now >= Date.parse(t.validFrom) && now < Date.parse(t.validUntil) : false;
  // urządzenia biletu (backend zwraca mieszkańcowi tylko urządzenia jego biletów); poll stanu co 10 s, gdy bilet aktywny
  const devices = useQuery(() => getApi().devices({ facilityId: facility.id }), [facility.id], { enabled: active, pollMs: active ? 10_000 : undefined });
  const unlockable = (devices.data?.items ?? []).filter((d) => d.capabilities.includes("UNLOCK") && t?.authorizedZoneIds.includes(d.zoneId));
  const zoneName = (zoneId: string) => facility.zones.find((z) => z.id === zoneId)?.name ?? zoneId;

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight">Twój bilet</h1>
      {ticket.loading ? (
        <SkeletonList rows={2} label="Ładowanie biletu…" />
      ) : ticket.error ? (
        <ErrorState error={ticket.error} title="Nie udało się pobrać biletu" onRetry={ticket.refetch} />
      ) : (
        <TicketCard ticket={t!} facility={facility} startAt={booking.startAt} endAt={booking.endAt} partySize={booking.partySize} active={active}>
          <section aria-labelledby="entry" className="space-y-3 border-t border-line pt-4">
            <h2 id="entry" className="font-semibold">
              Wejście
            </h2>
            {!active ? (
              <p className="text-sm text-ink-muted">
                {now < Date.parse(t!.validFrom)
                  ? `Otwieranie wejścia z aplikacji będzie dostępne od ${formatDateTime(t!.validFrom)} (15 min przed startem).`
                  : "Ważność biletu minęła."}
              </p>
            ) : devices.loading ? (
              <SkeletonList rows={1} label="Sprawdzanie urządzeń…" />
            ) : devices.error ? (
              <ErrorState error={devices.error} title="Nie udało się sprawdzić urządzeń" onRetry={devices.refetch} />
            ) : unlockable.length === 0 ? (
              <Notice tone="warn" title="Brak urządzenia do otwarcia">
                Ten obiekt nie ma zamka obsługiwanego z aplikacji. Pokaż kod biletu obsłudze obiektu.
              </Notice>
            ) : (
              unlockable.map((d) =>
                d.online ? (
                  <UnlockPanel key={d.id} bookingId={booking.id} deviceId={d.id} label={zoneName(d.zoneId)} />
                ) : (
                  <Notice key={d.id} tone="warn" title={`${zoneName(d.zoneId)}: urządzenie offline — plan B`}>
                    Zamek nie ma teraz łączności, więc nie wyślemy polecenia (nie udajemy otwarcia). Pokaż kod biletu obsłudze lub skontaktuj się z dyspozytorem MOSiR.
                  </Notice>
                ),
              )
            )}
            <p className="text-xs text-ink-muted">Otwarcie w aplikacji nie jest potwierdzeniem obecności. Wyjście ewakuacyjne działa niezależnie od aplikacji.</p>
          </section>
        </TicketCard>
      )}
      <CancelBox booking={booking} onChange={onChange} />
    </>
  );
}

function CancelBox({ booking, onChange }: { booking: Booking; onChange: (b: Booking) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function cancel() {
    setPending(true);
    setError(null);
    try {
      const res = await getApi().cancel(booking.id, "Anulowane przez mieszkańca");
      onChange(res.booking);
    } catch (e) {
      setError(e);
      setPending(false);
    }
  }

  return (
    <Card className="p-4">
      {!confirming ? (
        <Button variant="danger" onClick={() => setConfirming(true)}>
          Anuluj rezerwację
        </Button>
      ) : (
        <div className="space-y-3">
          <p className="text-[15px]">
            Anulować rezerwację?{booking.amountGrosze > 0 && ` Zwrot ${formatPrice(booking.amountGrosze)} zostanie zarejestrowany (symulacja).`} Bilet przestanie działać.
          </p>
          {error ? <Notice tone="danger">{userMessage(error)}</Notice> : null}
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" onClick={cancel} loading={pending} data-testid="confirm-cancel">
              Tak, anuluj
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={pending}>
              Nie, zostaw
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function ClosedView({ booking, facility }: { booking: Booking; facility: Facility }) {
  const text: Record<string, string> = {
    CANCELLED: "Rezerwacja została anulowana.",
    EXPIRED: "Blokada wygasła przed płatnością — termin wrócił do puli.",
    COMPLETED: "Rezerwacja zakończona. Dziękujemy!",
  };
  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight">Rezerwacja</h1>
      <Summary booking={booking} facility={facility} />
      <Notice tone={booking.status === "COMPLETED" ? "ok" : "info"}>
        {text[booking.status]}
        {booking.cancelReason && <span className="mt-1 block">Powód: {booking.cancelReason}</span>}
      </Notice>
      {booking.status !== "COMPLETED" && (
        <Link href={`/app/facility/${facility.id}`} className="inline-flex h-10 items-center rounded-md bg-brand px-4 font-medium text-white hover:bg-brand-hover">
          Zarezerwuj inny termin
        </Link>
      )}
    </>
  );
}
