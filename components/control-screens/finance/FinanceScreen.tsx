"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { href, Kpi, KPI_HATCH, KpiStrip, PageHead, Screen, TabLinks, useControl, useScreenTitle } from "@/components/control-ui";
import { ZL, N } from "@/lib/demo/control/format";
import type { FinTab } from "./fin";
import { FinCompare, FinOverview } from "./FinOverview";
import { FinLedger } from "./FinLedger";
import { PilotReport } from "./PilotReport";
import { RoiSimulator } from "./RoiSimulator";

type Tab = FinTab | "report";

const TABS: readonly (readonly [Tab, string])[] = [
  ["overview", "Przegląd"],
  ["ledger", "Rejestr oszczędności"],
  ["roi", "Symulator ROI kwartalnego"],
  ["compare", "Porównanie obiektów"],
  ["report", "Raport pilotażu"],
];
const isFinTab = (t: string | null): t is FinTab => t === "overview" || t === "ledger" || t === "roi" || t === "compare";

/** Adres zakładki: 4 zakładki demo → /operator/finance?tab=…, raport pilotażu (realny) → /operator/report. */
export const finTabHref = (k: Tab) => (k === "report" ? href.report() : `${href.finance()}?tab=${k}`);

/**
 * Finanse i oszczędności (CONTROL) — 4 zakładki 1:1 z projektu (dane demo z magazynu: rejestr, ROI) + zakładka
 * „Raport pilotażu” z realnym raportem backendu (ReportView w Legacy). Zakładka w URL (?tab=) — bez parametru
 * obowiązuje `state.finTab` (np. cc → go(href.finance(), { finTab: "roi" })).
 */
export function FinanceScreen({ report }: { report?: boolean }) {
  const ctl = useControl();
  const { state, sums, setUi } = ctl;
  const param = useSearchParams().get("tab");
  const urlTab = isFinTab(param) ? param : null;
  const tab: Tab = report ? "report" : (urlTab ?? state.finTab);
  useScreenTitle(report ? "Raport pilotażu" : "Finanse i oszczędności");

  // zapamiętaj zakładkę z URL w magazynie (przeżywa nawigację jak w prototypie)
  useEffect(() => {
    if (urlTab && urlTab !== state.finTab) setUi({ finTab: urlTab });
  }, [urlTab, state.finTab, setUi]);

  const { meas, est, rev, fcst, inv, roiM, roiF } = sums;
  const net = meas + rev - inv;
  const netF = meas + rev + fcst - inv;

  return (
    <Screen>
      <PageHead
        title="Finanse i oszczędności"
        demo={!report}
        sub="Gdzie MOSiR wydaje pieniądze i jak SPORTGRID poprawia wynik. Wartości zmierzone, szacowane i prognozy są rozdzielone."
      />
      {!report && (
        <KpiStrip min={160} label="Wynik finansowy Q4 (dane demonstracyjne)">
          <Kpi first label="Oszczędności Q4" tag="measured" value={ZL(meas)} sub="licznik vs. linia bazowa" />
          <Kpi label="Uniknięte koszty" tag="estimated" tagText="Szacowane" value={ZL(est, est % 1 ? 2 : 0)} sub="nie wliczane do ROI" live />
          <Kpi label="Dodatkowy przychód" tag="measured" value={ZL(rev)} sub="Q4 2026" />
          <Kpi label="Nakłady inwestycyjne" value={ZL(inv)} sub="integracja i wdrożenie" />
          <Kpi label="Zwrot nakładów" tag="measured" value={N(roiM, 1) + " %"} sub={"wynik netto " + (net >= 0 ? "+" : "−") + ZL(Math.abs(net))} />
          <Kpi label="Koniec Q4" tag="forecast" value={N(roiF, 1) + " %"} sub={"netto " + (netF >= 0 ? "+" : "") + ZL(netF)} style={{ background: KPI_HATCH }} />
        </KpiStrip>
      )}
      <TabLinks items={TABS} value={tab} hrefFor={finTabHref} label="Zakładki finansów" />
      {tab === "overview" && <FinOverview />}
      {tab === "ledger" && <FinLedger />}
      {tab === "roi" && <RoiSimulator />}
      {tab === "compare" && <FinCompare />}
      {tab === "report" && <PilotReport />}
    </Screen>
  );
}
