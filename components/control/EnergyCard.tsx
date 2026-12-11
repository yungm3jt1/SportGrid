"use client";

import { useState } from "react";
import { useQuery } from "@/lib/client/hooks";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, CardHeader } from "../ui/Card";
import { SkeletonList } from "../ui/States";
import { controlApi } from "./controlApi";
import { ErrorLine, NumInput } from "./shared";

const pln = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" });
const num = (v: number, d = 2) => v.toLocaleString("pl-PL", { maximumFractionDigits: d, minimumFractionDigits: 0 });

/**
 * Szacowany unikniony koszt. Wszystkie liczby to SZACUNEK z mocy nominalnej i ceny wpisanych przez operatora —
 * ESP32 nie mierzy zużycia, więc etykieta „Szacunek, nie pomiar” jest obowiązkowa przy każdej wartości.
 */
export function EnergyCard({ deviceId }: { deviceId: string }) {
  const q = useQuery((signal) => controlApi.energy({ deviceId }, signal), [deviceId], { pollMs: 10000 });
  const [price, setPrice] = useState<number | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  async function savePrice() {
    if (price === "" || price < 0.01 || price > 20) {
      setError(new Error("Cena 0,01–20 zł/kWh"));
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await controlApi.updateEnergySettings(Number(price), deviceId);
      setSaved(true);
      setPrice("");
      await q.refetch();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const d = q.data;
  return (
    <Card>
      <CardHeader title="Szacowany unikniony koszt" description="Ostatnie 30 dni · na podstawie potwierdzonych wyłączeń przez automatyzacje" action={<Badge tone="warn">Szacunek — nie pomiar</Badge>} />
      <div className="space-y-4 p-4">
        <p className="text-sm text-ink-muted">
          Szacowany unikniony koszt — SZACUNEK, nie pomiar. Moc nominalna i cena energii są wartościami konfiguracyjnymi; urządzenie nie mierzy zużycia.
        </p>
        {q.loading ? (
          <SkeletonList rows={1} label="Ładowanie szacunku…" />
        ) : q.error ? (
          <ErrorLine error={q.error} />
        ) : d ? (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-md border border-line p-3">
                <p className="text-xs text-ink-muted">Szacowany unikniony koszt</p>
                <p className="text-2xl font-semibold tabular" data-testid="energy-total-cost">≈ {pln.format(d.totals.avoidedCostPln)}</p>
              </div>
              <div className="rounded-md border border-line p-3">
                <p className="text-xs text-ink-muted">Szacowana uniknięta energia</p>
                <p className="text-2xl font-semibold tabular">≈ {num(d.totals.avoidedKwh, 3)} kWh</p>
              </div>
              <div className="rounded-md border border-line p-3">
                <p className="text-xs text-ink-muted">Wzór</p>
                <p className="font-mono text-sm">{d.formula || "P kW × t h × C zł/kWh"}</p>
                <p className="text-xs text-ink-muted">C = {num(d.pricePlnPerKwh)} zł/kWh</p>
              </div>
            </div>
            {d.items.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead className="text-left text-xs text-ink-muted">
                    <tr>
                      <th className="py-1 pr-3 font-medium">Wyjście</th>
                      <th className="py-1 pr-3 font-medium">Moc nominalna</th>
                      <th className="py-1 pr-3 font-medium">Uniknięte godziny</th>
                      <th className="py-1 pr-3 font-medium">kWh (szac.)</th>
                      <th className="py-1 font-medium">Koszt (szac.)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line tabular">
                    {d.items.map((it) => (
                      <tr key={it.outputId}>
                        <td className="py-1.5 pr-3">{it.label} <span className="text-xs text-ink-muted">({it.runsCounted} wył.)</span></td>
                        <td className="py-1.5 pr-3">{num(it.nominalPowerW, 0)} W</td>
                        <td className="py-1.5 pr-3">{num(it.avoidedHours)} h</td>
                        <td className="py-1.5 pr-3">{num(it.avoidedKwh, 3)}</td>
                        <td className="py-1.5">{pln.format(it.avoidedCostPln)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {d.assumptions.length > 0 && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Założenia</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink-muted">
                  {d.assumptions.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : null}
        <div className="flex flex-wrap items-end gap-2">
          <NumInput label="Cena energii [zł/kWh]" value={price} min={0.01} max={20} step={0.01} onChange={setPrice} className="w-44" />
          <Button size="sm" variant="secondary" onClick={savePrice} loading={busy}>
            Zapisz cenę
          </Button>
          <span role="status" aria-live="polite" className="text-xs text-ink-muted">{saved ? "Zapisano" : ""}</span>
        </div>
        {error != null && <ErrorLine error={error} />}
      </div>
    </Card>
  );
}
