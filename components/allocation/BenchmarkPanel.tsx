"use client";

import { formatNumber, formatPercent, formatYmd, getApi, plural, UNASSIGNED_REASON_LABEL, warsawYmd, addDaysYmd } from "@/lib/client";
import { useQuery } from "@/lib/client/hooks";
import { Card, CardBody, CardHeader } from "../ui/Card";
import { MetricTile } from "../ui/Metric";
import { ErrorState, Notice, SkeletonList } from "../ui/States";
import { ComparisonBars, ComparisonLegend } from "./ComparisonBars";

/**
 * GET /optimizer/benchmark — algorytm vs FIFO na całym syntetycznym zbiorze (domyślnie 90 dni historii + 14 dni naprzód).
 * Liczone na żywo przy każdym wywołaniu; UI niczego nie wpisuje na sztywno.
 * Jeśli backend zwraca `validated` (tylko przydziały rezerwowalne), te liczby są główne.
 */
export function BenchmarkPanel() {
  const q = useQuery(() => getApi().benchmark(), []);

  return (
    <Card>
      <CardHeader
        title="Benchmark na całym zbiorze demo"
        description="Te same zgłoszenia, wolne sloty i ograniczenia — dwie metody przydziału. Symulacja kontrfaktyczna na danych syntetycznych, nie prognoza."
        action={
          <button type="button" onClick={q.refetch} className="text-sm font-medium text-brand hover:underline" disabled={q.refreshing}>
            {q.refreshing ? "Liczenie…" : "Policz ponownie"}
          </button>
        }
      />
      <CardBody>
        {q.loading ? (
          <SkeletonList rows={4} label="Liczenie benchmarku…" />
        ) : q.error ? (
          <ErrorState error={q.error} title="Nie udało się policzyć benchmarku" onRetry={q.refetch} />
        ) : (
          (() => {
            const d = q.data!;
            const r = d.report;
            const v = d.validated;
            const total = d.params.totalRequests;
            const opt = v ? v.optimizer : { assignedRequests: r.optimizer.assignedRequests, assignedPersonMinutes: r.optimizer.assignedPersonMinutes };
            const fifo = v ? v.fifo : { assignedRequests: r.fifo.assignedRequests, assignedPersonMinutes: r.fifo.assignedPersonMinutes };
            const reasons = [...new Set([...Object.keys(r.optimizer.unassignedByReason), ...Object.keys(r.fifo.unassignedByReason)])];
            const dReq = opt.assignedRequests - fifo.assignedRequests;
            return (
              <div className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-3">
                  <MetricTile
                    label="Obsłużone zgłoszenia"
                    value={`${formatNumber(opt.assignedRequests)} vs ${formatNumber(fifo.assignedRequests)}`}
                    detail={`algorytm vs FIFO · ${dReq >= 0 ? "+" : ""}${formatNumber(dReq)} (${total ? formatPercent(opt.assignedRequests / total) : "—"} vs ${total ? formatPercent(fifo.assignedRequests / total) : "—"} z ${formatNumber(total)})`}
                    source="benchmark"
                    testId="bench-requests"
                  />
                  <MetricTile
                    label="Osobo-minuty sportu"
                    value={`${dReq >= 0 && opt.assignedPersonMinutes >= fifo.assignedPersonMinutes ? "+" : ""}${formatNumber(opt.assignedPersonMinutes - fifo.assignedPersonMinutes)}`}
                    detail={`${formatNumber(opt.assignedPersonMinutes)} vs ${formatNumber(fifo.assignedPersonMinutes)}`}
                    source="benchmark"
                  />
                  <MetricTile
                    label="Obsłużone osoby"
                    value={`${r.delta.servedPersons >= 0 ? "+" : ""}${formatNumber(r.delta.servedPersons)}`}
                    detail={`${formatNumber(r.optimizer.servedPersons)} vs ${formatNumber(r.fifo.servedPersons)}${v ? " (siatka algorytmu)" : ""}`}
                    source="benchmark"
                  />
                </div>

                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="space-y-3">
                    <ComparisonLegend />
                    <ComparisonBars
                      caption="Benchmark: FIFO vs algorytm"
                      rows={[
                        { label: "Obsłużone zgłoszenia", fifo: fifo.assignedRequests, algo: opt.assignedRequests, max: total, format: formatNumber },
                        { label: "Osobo-minuty", fifo: fifo.assignedPersonMinutes, algo: opt.assignedPersonMinutes, format: formatNumber },
                        { label: "Trafione preferencje obiektu", fifo: r.fifo.preferredFacilityHits, algo: r.optimizer.preferredFacilityHits, format: formatNumber },
                      ]}
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-sm font-medium">Dlaczego zgłoszenia zostały bez przydziału</p>
                    <div className="overflow-x-auto rounded-md border border-line">
                      <table className="w-full text-sm">
                        <thead className="bg-sunken text-left text-ink-muted">
                          <tr>
                            <th className="px-3 py-1.5 font-medium">Powód</th>
                            <th className="px-3 py-1.5 text-right font-medium">FIFO</th>
                            <th className="px-3 py-1.5 text-right font-medium">Algorytm</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reasons.map((k) => {
                            const key = k as keyof typeof r.fifo.unassignedByReason;
                            return (
                              <tr key={k} className="border-t border-line">
                                <td className="px-3 py-1.5">{UNASSIGNED_REASON_LABEL[k] ?? k}</td>
                                <td className="px-3 py-1.5 text-right tabular">{formatNumber(r.fifo.unassignedByReason[key] ?? 0)}</td>
                                <td className="px-3 py-1.5 text-right tabular">{formatNumber(r.optimizer.unassignedByReason[key] ?? 0)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <p className="mt-2 text-xs text-ink-muted">
                      Większość braków wynika z ograniczeń (okno czasowe, budżet, pojemność) — tych nie naprawi żadna kolejność; algorytm zmniejsza głównie kolizje.
                    </p>
                  </div>
                </div>

                {v && (
                  <Notice tone="info" title="Liczby zweryfikowane jako rezerwowalne">
                    Główne wartości uwzględniają tylko przydziały, które backend potwierdził jako możliwe do zarezerwowania (cały wolny slot, bez kolizji, reguła „tylko grupy”).
                    Surowy wynik algorytmu: {formatNumber(r.optimizer.assignedRequests)} vs FIFO {formatNumber(r.fifo.assignedRequests)}.
                  </Notice>
                )}

                <details className="rounded-md border border-line bg-canvas p-3 text-sm">
                  <summary className="cursor-pointer font-medium">Parametry i założenia</summary>
                  <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                    <dt className="text-ink-muted">Okres</dt>
                    <dd>
                      {formatYmd(warsawYmd(d.params.from))} – {formatYmd(addDaysYmd(warsawYmd(d.params.to), -1))} ({plural(r.partitions, "dzień ze zgłoszeniami", "dni ze zgłoszeniami", "dni ze zgłoszeniami")})
                    </dd>
                    <dt className="text-ink-muted">Dane</dt>
                    <dd>
                      {plural(total, "zgłoszenie", "zgłoszenia", "zgłoszeń")}, {plural(d.params.totalSlots, "wolny slot", "wolne sloty", "wolnych slotów")},{" "}
                      {plural(d.params.totalResources, "zasób", "zasoby", "zasobów")}; ziarno {d.params.seed ?? "—"}, kotwica {d.params.anchorDate ?? "—"}
                    </dd>
                    <dt className="text-ink-muted">Czas obliczeń</dt>
                    <dd>
                      {formatNumber(Math.round(d.runtimeMs))} ms · optimum udowodnione w {r.optimizer.provenOptimalPartitions} z {r.partitions} dni
                    </dd>
                  </dl>
                  <ul className="mt-2 list-disc space-y-0.5 pl-5 text-ink-muted">
                    {r.assumptions.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                </details>
                <p className="text-xs text-ink-muted">{d.disclaimer}</p>
              </div>
            );
          })()
        )}
      </CardBody>
    </Card>
  );
}
