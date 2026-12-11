"use client";

/**
 * DEMO: karta „Zużycie i koszty” Centrum dowodzenia (Main.dc.html 672-697, renderVals 2367-2377).
 * Tryb „Moc sieci, 24 h”: seria dziś (ostatni punkt = bieżąca moc sieci po poleceniach) vs tydzień temu;
 * tryb „Koszt energii, 30 dni”: ostatnie 30 dni vs ten sam okres 2025. Serie stałe z CH (lib/demo/control/state).
 */
import { useMemo } from "react";
import { Card, ChartLegend, LineChart, Seg, sx, useControl, type ChartTick } from "@/components/control-ui";
import { AR, LN, N, ZL } from "@/lib/demo/control/format";
import { CH } from "@/lib/demo/control/state";

const W = 720;
const H = 180;
const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0);

interface ChartView {
  a: string;
  aa: string;
  b: string;
  yt: ChartTick[];
  xt: ChartTick[];
  la: string;
  lb: string;
  now: { left: number; top: number; label: string };
  sum: string;
  sumL: string;
  kwh: string;
  kwhL: string;
}

function powerView(netKW: number): ChartView {
  const tw = CH.tw.slice();
  tw[tw.length - 1] = netKW;
  const avgT = sum(tw) / tw.length;
  const avgL = sum(CH.lw.slice(0, tw.length)) / tw.length;
  return {
    a: LN(tw, W, H, 400, 1600, 73),
    aa: AR(tw, W, H, 400, 1600, 73),
    b: LN(CH.lw, W, H, 400, 1600, 73),
    yt: [
      { l: "1 600 kW", at: 0 },
      { l: "1 000 kW", at: 50 },
      { l: "400 kW", at: 100 },
    ],
    xt: [
      { l: "00:00", at: 0 },
      { l: "06:00", at: 25 },
      { l: "12:00", at: 50 },
      { l: "18:00", at: 75 },
      { l: "24:00", at: 100 },
    ],
    la: "Dziś",
    lb: "Ten sam dzień tydzień temu",
    now: { left: (65 / 72) * 100, top: (1 - (netKW - 400) / 1200) * 100, label: N(netKW, 0) + " kW" },
    sum: N((avgT / avgL - 1) * 100, 1) + " %",
    sumL: "Średnia moc dziś vs. tydzień temu",
    kwh: N(avgT * 21.67, 0) + " kWh",
    kwhL: "Energia od 00:00",
  };
}

function costView(): ChartView {
  return {
    a: LN(CH.cd, W, H, 12000, 24000, 30),
    aa: AR(CH.cd, W, H, 12000, 24000, 30),
    b: LN(CH.cl, W, H, 12000, 24000, 30),
    yt: [
      { l: "24 tys. zł", at: 0 },
      { l: "18 tys. zł", at: 50 },
      { l: "12 tys. zł", at: 100 },
    ],
    xt: [
      { l: "10.11", at: 0 },
      { l: "20.11", at: 34.5 },
      { l: "30.11", at: 69 },
      { l: "09.12", at: 100 },
    ],
    la: "Ostatnie 30 dni",
    lb: "Ten sam okres 2025",
    now: { left: 100, top: (1 - (CH.cd[29] - 12000) / 12000) * 100, label: ZL(Math.round(CH.cd[29])) },
    sum: N((sum(CH.cd) / sum(CH.cl) - 1) * 100, 1) + " %",
    sumL: "Koszt energii vs. rok temu (r/r)",
    kwh: ZL(Math.round(sum(CH.cd))),
    kwhL: "Suma 30 dni",
  };
}

export function ConsumptionChart() {
  const { state, setUi, network } = useControl();
  const mode = state.chart;
  const ch = useMemo(() => (mode === "power" ? powerView(network.netKW) : costView()), [mode, network.netKW]);

  return (
    <Card as="section" aria-labelledby="cc-chart-h">
      <div className="ch">
        <h2 className="ct" id="cc-chart-h" style={{ margin: 0 }}>
          Zużycie i koszty
        </h2>
        <Seg
          label="Zakres wykresu"
          value={mode}
          onChange={(k) => setUi({ chart: k })}
          items={[
            { k: "power", l: "Moc sieci, 24 h" },
            { k: "cost", l: "Koszt energii, 30 dni" },
          ]}
        />
      </div>
      <div style={sx("padding:12px 14px 14px;display:flex;flex-direction:column;gap:12px")}>
        <div className="row" style={sx("gap:28px;flex-wrap:wrap")} aria-live="polite">
          <div style={sx("display:flex;flex-direction:column;gap:1px")}>
            <span className="ks">{ch.sumL}</span>
            <span className="mono" style={sx("font-size:16px;font-weight:600")}>
              {ch.sum}
            </span>
          </div>
          <div style={sx("display:flex;flex-direction:column;gap:1px")}>
            <span className="ks">{ch.kwhL}</span>
            <span className="mono" style={sx("font-size:16px;font-weight:600")}>
              {ch.kwh}
            </span>
          </div>
          <ChartLegend a={ch.la} b={ch.lb} />
        </div>
        <LineChart
          W={W}
          H={H}
          boxStyle={sx("margin:0 8px 20px 70px")}
          ariaLabel={`Wykres: ${ch.la} wobec ${ch.lb}`}
          yTicks={ch.yt}
          xTicks={ch.xt}
          now={ch.now}
          paths={[
            { d: ch.aa, fill: "rgba(237,237,239,.05)" },
            { d: ch.b, stroke: "#6B6B73", width: 1.5, dash: "4 4" },
            { d: ch.a, stroke: "#EDEDEF", width: 1.75 },
          ]}
        />
      </div>
    </Card>
  );
}
