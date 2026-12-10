"use client";

import { useMemo, useState } from "react";
import { addDaysYmd, formatNumber, formatPercent, formatPrice, formatYmd, getApi, warsawDayRange, warsawYmd, type Facility } from "@/lib/client";
import { useQuery } from "@/lib/client/hooks";
import { useSession } from "../auth/Session";
import { BarChart } from "../charts/BarChart";
import { Card, CardBody, CardHeader } from "../ui/Card";
import { Segmented } from "../ui/Field";
import { MetricTile } from "../ui/Metric";
import { ErrorState, SkeletonList } from "../ui/States";

type Period = "past30" | "past90" | "next14";

const PERIODS: { value: Period; label: string }[] = [
  { value: "past30", label: "Ostatnie 30 dni" },
  { value: "past90", label: "Ostatnie 90 dni" },
  { value: "next14", label: "Najbliższe 14 dni" },
];

/** Raport pilotażu z GET /reports/summary — wszystkie liczby liczone przez backend z danych syntetycznych. */
export function ReportView({ facilities }: { facilities: Facility[] }) {
  const { serverNow } = useSession();
  const today = warsawYmd(new Date(serverNow()));
  const [period, setPeriod] = useState<Period>("past30");
  const range = useMemo(() => {
    if (period === "next14") return { from: warsawDayRange(today).from, to: warsawDayRange(addDaysYmd(today, 14)).from };
    const days = period === "past30" ? 30 : 90;
    return { from: warsawDayRange(addDaysYmd(today, -days)).from, to: warsawDayRange(today).from };
  }, [period, today]);
  const q = useQuery(() => getApi().report(range), [range.from, range.to]);

  const byDay = useMemo(() => {
    const m = new Map<string, { booked: number; available: number; bookings: number }>();
    for (const r of q.data?.byFacilityDay ?? []) {
      const v = m.get(r.date) ?? { booked: 0, available: 0, bookings: 0 };
      v.booked += r.bookedMinutes;
      v.available += r.availableMinutes;
      v.bookings += r.completedOrConfirmed;
      m.set(r.date, v);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [q.data]);

  const byFacility = useMemo(() => {
    const m = new Map<string, { bookings: number; cancelled: number; participants: number; booked: number; available: number; revenue: number; refunded: number }>();
    for (const r of q.data?.byFacilityDay ?? []) {
      const v = m.get(r.facilityId) ?? { bookings: 0, cancelled: 0, participants: 0, booked: 0, available: 0, revenue: 0, refunded: 0 };
      v.bookings += r.completedOrConfirmed;
      v.cancelled += r.cancelled;
      v.participants += r.participants;
      v.booked += r.bookedMinutes;
      v.available += r.availableMinutes;
      v.revenue += r.revenueGrosze;
      v.refunded += r.refundedGrosze;
      m.set(r.facilityId, v);
    }
    return m;
  }, [q.data]);

  const t = q.data?.totals;

  return (
    <div className="space-y-5">
      <Segmented label="Okres" value={period} onChange={setPeriod} options={PERIODS} />
      {q.loading ? (
        <SkeletonList rows={4} label="Liczenie raportu…" />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : (
        t && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <MetricTile
                label="Wykorzystanie okien MOSiR"
                value={formatPercent(t.utilization, 1)}
                detail={`${formatNumber(Math.round(t.bookedMinutes / 60))} z ${formatNumber(Math.round(t.availableMinutes / 60))} h`}
                source="computed"
                testId="metric-utilization"
              />
              <MetricTile label="Rezerwacje zrealizowane / potwierdzone" value={formatNumber(t.completedOrConfirmed)} detail={`${formatNumber(t.participants)} uczestników`} source="computed" />
              <MetricTile label="Anulowane / wygasłe" value={`${formatNumber(t.cancelled)} / ${formatNumber(t.expired)}`} detail={`zwroty (mock): ${formatPrice(t.refundedGrosze)}`} source="computed" />
              <MetricTile
                label="Niezaspokojone zgłoszenia"
                value={formatNumber(t.unfulfilledRequests)}
                detail={`incydenty urządzeń: ${formatNumber(t.deviceIncidents)}`}
                source="computed"
              />
            </div>

            <Card>
              <CardHeader title="Wykorzystanie dzień po dniu" description="Zarezerwowane minuty ÷ minuty w oknach MOSiR, obiekty z tego raportu łącznie." />
              <CardBody>
                {byDay.length === 0 ? (
                  <p className="text-sm text-ink-muted">Brak danych w tym okresie.</p>
                ) : (
                  <BarChart
                    title="Wykorzystanie (%)"
                    valueLabel="Wykorzystanie"
                    formatAxis={(v) => formatPercent(v)}
                    max={Math.max(0.1, Math.ceil(Math.max(...byDay.map(([, v]) => (v.available ? v.booked / v.available : 0))) * 10) / 10)}
                    bars={byDay.map(([d, v]) => {
                      const u = v.available ? v.booked / v.available : 0;
                      return {
                        key: d,
                        label: formatYmd(d),
                        tick: d.slice(8, 10) + "." + d.slice(5, 7),
                        value: u,
                        display: formatPercent(u, 1),
                        detail: `${formatNumber(v.bookings)} rezerwacji · ${Math.round(v.booked / 60)} z ${Math.round(v.available / 60)} h`,
                      };
                    })}
                  />
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Obiekty" />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="bg-sunken text-left text-ink-muted">
                    <tr>
                      <th className="px-4 py-2 font-medium">Obiekt</th>
                      <th className="px-4 py-2 text-right font-medium">Wykorzystanie</th>
                      <th className="px-4 py-2 text-right font-medium">Rezerwacje</th>
                      <th className="px-4 py-2 text-right font-medium">Uczestnicy</th>
                      <th className="px-4 py-2 text-right font-medium">Anulowane</th>
                      <th className="px-4 py-2 text-right font-medium">Przychód (mock)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {facilities.map((f) => {
                      const v = byFacility.get(f.id);
                      return (
                        <tr key={f.id} className="border-t border-line">
                          <td className="px-4 py-2">{f.name}</td>
                          <td className="px-4 py-2 text-right tabular">{v && v.available ? formatPercent(v.booked / v.available, 1) : "—"}</td>
                          <td className="px-4 py-2 text-right tabular">{v ? formatNumber(v.bookings) : "—"}</td>
                          <td className="px-4 py-2 text-right tabular">{v ? formatNumber(v.participants) : "—"}</td>
                          <td className="px-4 py-2 text-right tabular">{v ? formatNumber(v.cancelled) : "—"}</td>
                          <td className="px-4 py-2 text-right tabular">{v ? formatPrice(v.revenue - v.refunded) : "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
            <p className="text-xs text-ink-muted">
              Okres: {formatYmd(warsawYmd(q.data!.from))} – {formatYmd(addDaysYmd(warsawYmd(q.data!.to), -1))}. Źródło: GET /reports/summary, dane syntetyczne (seed demo) — nie są to
              statystyki MOSiR. Kwoty to płatności symulowane.
            </p>
          </>
        )
      )}
    </div>
  );
}
