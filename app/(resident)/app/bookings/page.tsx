"use client";

import Link from "next/link";
import { useSession } from "@/components/auth/Session";
import { BookingStatusBadge } from "@/components/ui/Badge";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/States";
import { formatLongDay, formatPrice, formatRange, getApi, type Booking } from "@/lib/client";
import { useCatalog } from "@/lib/client/catalog";
import { useQuery } from "@/lib/client/hooks";

export default function BookingsPage() {
  const { serverNow } = useSession();
  const catalog = useCatalog();
  const q = useQuery(() => getApi().bookings({ limit: 1000 }), []);

  if (q.loading || catalog.loading) return <SkeletonList rows={4} label="Ładowanie rezerwacji…" />;
  if (q.error || catalog.error) return <ErrorState error={q.error ?? catalog.error} onRetry={() => (q.refetch(), catalog.refetch())} />;

  const now = serverNow();
  const items = q.data!.items;
  const upcoming = items
    .filter((b) => (b.status === "HOLD" || b.status === "CONFIRMED") && Date.parse(b.endAt) > now)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
  const past = items.filter((b) => !upcoming.includes(b)).sort((a, b) => b.startAt.localeCompare(a.startAt));

  const row = (b: Booking) => {
    const r = catalog.data!.resourceById.get(b.resourceId);
    const live = b.status === "CONFIRMED" && Date.parse(b.startAt) - 15 * 60000 <= now && now < Date.parse(b.endAt);
    return (
      <li key={b.id}>
        <Link
          href={`/app/bookings/${encodeURIComponent(b.id)}`}
          className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface p-4 shadow-card transition-colors hover:border-brand/40"
          data-testid="booking-row"
        >
          <div className="min-w-0">
            <p className="text-sm text-ink-muted">{formatLongDay(b.startAt)}</p>
            <p className="font-semibold tabular">{formatRange(b.startAt, b.endAt)}</p>
            <p className="truncate text-sm text-ink">{r?.facility.name ?? b.resourceId}</p>
            {b.cancelReason && <p className="mt-0.5 text-sm text-ink-muted">{b.cancelReason}</p>}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            {live ? <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-medium text-white">Trwa teraz</span> : <BookingStatusBadge status={b.status} />}
            <span className="text-sm text-ink-muted">{formatPrice(b.amountGrosze)}</span>
          </div>
        </Link>
      </li>
    );
  };

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold tracking-tight">Moje rezerwacje</h1>
      <section aria-labelledby="upcoming">
        <h2 id="upcoming" className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-muted">
          Nadchodzące
        </h2>
        {upcoming.length ? (
          <ul className="space-y-2">{upcoming.map(row)}</ul>
        ) : (
          <EmptyState
            title="Nie masz nadchodzących rezerwacji"
            description="Wybierz obiekt i wolny termin — rezerwacja zajmuje mniej niż minutę."
            action={
              <Link href="/app" className="inline-flex h-10 items-center rounded-md bg-brand px-4 font-medium text-white hover:bg-brand-hover">
                Znajdź termin
              </Link>
            }
          />
        )}
      </section>
      {past.length > 0 && (
        <section aria-labelledby="history">
          <h2 id="history" className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-muted">
            Historia
          </h2>
          <ul className="space-y-2">{past.slice(0, 30).map(row)}</ul>
          {past.length > 30 && <p className="mt-2 text-sm text-ink-muted">Pokazano 30 najnowszych z {past.length}.</p>}
        </section>
      )}
    </div>
  );
}
