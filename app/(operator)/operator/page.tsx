"use client";

import Link from "next/link";
import { useSession } from "@/components/auth/Session";
import { PageHeader } from "@/components/layout/StaffShell";
import { DevicesPanel, EventsPanel } from "@/components/ops/DevicesAndEvents";
import { FacilityStatusBadge, Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { MetricTile } from "@/components/ui/Metric";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { addDaysYmd, formatNumber, formatPercent, formatRange, getApi, plural, warsawDayRange, warsawYmd } from "@/lib/client";
import { useCatalog } from "@/lib/client/catalog";
import { useQuery } from "@/lib/client/hooks";

export default function OperatorDashboard() {
  const { serverNow } = useSession();
  const catalog = useCatalog();
  const today = warsawYmd(new Date(serverNow()));
  const day = warsawDayRange(today);
  const week = { from: day.from, to: warsawDayRange(addDaysYmd(today, 7)).from };

  const todayBookings = useQuery(() => getApi().bookings({ from: day.from, to: day.to, limit: 1000 }), [day.from], { pollMs: 30_000 });
  const report = useQuery(() => getApi().report(week), [week.from]);
  const open = useQuery(() => getApi().optimizerRequests({ status: "OPEN", limit: 1000 }), []);
  const devices = useQuery(() => getApi().devices(), [], { pollMs: 10_000 });

  if (catalog.loading) return <SkeletonList rows={5} label="Ładowanie pulpitu…" />;
  if (catalog.error) return <ErrorState error={catalog.error} onRetry={catalog.refetch} />;
  const { facilities, resourceById } = catalog.data!;

  const active = (todayBookings.data?.items ?? []).filter((b) => b.status === "CONFIRMED" || b.status === "COMPLETED" || b.status === "HOLD");
  const now = serverNow();
  const live = active.filter((b) => Date.parse(b.startAt) <= now && now < Date.parse(b.endAt));
  const offline = (devices.data?.items ?? []).filter((d) => !d.online);
  const perFacilityToday = (id: string) => active.filter((b) => resourceById.get(b.resourceId)?.facility.id === id).length;

  return (
    <>
      <PageHeader title="Pulpit operatora" description="Pięć obiektów przyszkolnych pilotażu (nie duże obiekty MOSiR). Szkoła ma pierwszeństwo, MOSiR obsługuje popołudnia i weekendy." />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricTile
          label="Rezerwacje dziś"
          value={todayBookings.data ? formatNumber(active.length) : "…"}
          detail={todayBookings.data ? `${live.length} trwa teraz` : undefined}
          source="live"
          testId="metric-today"
        />
        <MetricTile
          label="Wykorzystanie — najbliższe 7 dni"
          value={report.data ? formatPercent(report.data.totals.utilization, 1) : report.error ? "—" : "…"}
          detail={report.data ? `${formatNumber(report.data.totals.completedOrConfirmed)} potwierdzonych rezerwacji` : undefined}
          source="computed"
        />
        <MetricTile
          label="Urządzenia offline"
          value={devices.data ? formatNumber(offline.length) : "…"}
          detail={offline.length ? offline.map((d) => d.name ?? d.id).join(", ") : devices.data ? "Wszystkie online" : undefined}
          source="live"
        />
        <MetricTile
          label="Otwarte zgłoszenia grup"
          value={open.data ? formatNumber(open.data.items.length) : open.error ? "—" : "…"}
          detail="czekają na przydział terminu"
          source="live"
        />
      </div>

      <Link
        href="/operator/allocation"
        className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand/30 bg-brand-soft p-4 transition-colors hover:border-brand"
      >
        <div>
          <p className="font-semibold text-brand-ink">Dopasowanie terminów — algorytm alokacji</p>
          <p className="text-sm text-ink">
            {open.data ? `${plural(open.data.items.length, "zgłoszenie czeka", "zgłoszenia czekają", "zgłoszeń czeka")} na przydział.` : "Zgłoszenia grup czekają na przydział."} Porównaj
            przydział optymalny z kolejnością zgłoszeń (FIFO) na tych samych danych.
          </p>
        </div>
        <span className="inline-flex h-10 items-center rounded-md bg-brand px-4 font-medium text-white">Otwórz dopasowanie →</span>
      </Link>

      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Obiekty" description="Status i dzisiejsze rezerwacje" />
          <ul className="divide-y divide-line">
            {facilities.map((f) => {
              const fd = (devices.data?.items ?? []).filter((d) => d.facilityId === f.id);
              const off = fd.filter((d) => !d.online).length;
              return (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">{f.name}</p>
                    <p className="text-sm text-ink-muted">{f.statusReason ?? f.addressLabel}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <FacilityStatusBadge status={f.status} />
                    <Badge tone="neutral">{plural(perFacilityToday(f.id), "rezerwacja", "rezerwacje", "rezerwacji")} dziś</Badge>
                    {devices.data && (off ? <Badge tone="danger">{off} urządz. offline</Badge> : <Badge tone="ok">Urządzenia OK</Badge>)}
                  </div>
                </li>
              );
            })}
          </ul>
          {live.length > 0 && (
            <div className="border-t border-line px-4 py-3">
              <p className="mb-1.5 text-sm font-medium">Trwa teraz</p>
              <ul className="space-y-1 text-sm">
                {live.map((b) => (
                  <li key={b.id} className="flex justify-between gap-2">
                    <span>{resourceById.get(b.resourceId)?.facility.name}</span>
                    <span className="tabular text-ink-muted">
                      {formatRange(b.startAt, b.endAt)} · {b.partySize} os.
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
        <div className="space-y-5">
          <EventsPanel facilities={facilities} compact pollMs={10_000} limit={200} />
        </div>
      </div>
      <div className="mt-5">
        <DevicesPanel facilities={facilities} compact pollMs={10_000} />
      </div>
    </>
  );
}
