"use client";

/**
 * DEMO: Centrum dowodzenia SPORTGRID CONTROL 1:1 z projektu (Main.dc.html 580-775, renderVals 2294-2408).
 * Wszystkie liczby z magazynu demo (useControl) — wyłączenie OSW-HG-01 w panelu urządzenia od razu zmienia
 * moc sieci, status Hali Globus, alerty i rejestr oszczędności. Poprawki: prawdziwy czas Europe/Warsaw
 * (tylko po stronie klienta), liczebniki, minus U+2212.
 */
import { useState } from "react";
import { Btn, DemoTag, FacilityMap, Kpi, KpiStrip, KPI_HATCH, MapLegend, sx, useControl, useNow } from "@/components/control-ui";
import { N, PL, ZL, ZLauto, plural, pluralN, warsawClock, warsawLongDate } from "@/lib/demo/control/format";
import { ConsumptionChart } from "./ConsumptionChart";
import { FacilitiesTable } from "./FacilitiesTable";
import { MapSidePanel } from "./MapSidePanel";
import { AttentionCard, OpportunitiesCard } from "./OpportunitiesCard";
import { PilotNetwork } from "./PilotNetwork";
import { LiveKpis, LiveMapCard, useLiveNetwork } from "./LiveNetwork";

function Header({ facN }: { facN: number | null }) {
  const ctl = useControl();
  const now = useNow(1000);
  return (
    <div style={sx("display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap")}>
      <div style={sx("display:flex;flex-direction:column;gap:3px;min-width:0")}>
        <div className="row" style={sx("gap:10px;flex-wrap:wrap")}>
          <h1 className="ttl">Centrum dowodzenia</h1>
        </div>
        <p className="mut">
          Szkolne obiekty sportowe Lublina{facN != null ? `: ${pluralN(facN, PL.obiekt)}` : ""} · stan na{" "}
          {now ? (
            <>
              <span className="mono">{warsawClock(now)}</span>, {warsawLongDate(now)}
            </>
          ) : (
            <span className="mono">--:--</span>
          )}
        </p>
      </div>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <Btn onClick={() => ctl.flash("Raport dzienny wygenerowany (dane demonstracyjne)")}>Raport dzienny</Btn>
        <Btn variant="primary" onClick={() => ctl.startWizard()}>
          Dodaj obiekt
        </Btn>
      </div>
    </div>
  );
}

function NetworkKpis() {
  const { network: n, critN, openAlerts } = useControl();
  const z = (k: number) => (k === 1 ? "obiektu" : "obiektów");
  return (
    <KpiStrip min={150} label="Stan sieci">
      <Kpi first label="Obiekty" value={n.facN} sub="zarządzanych w sieci" />
      <Kpi label="Moc sieci teraz" value={N(n.netKW, 0)} unit="kW" sub={`${n.measuredN} z ${n.facN} ${z(n.facN)} mierzy moc`} live />
      <Kpi label="Czynne obiekty" value={n.openN} sub={`z ${n.facN}; zamknięte: ${n.closedN}, bez łączności: ${n.offlineN}`} />
      <Kpi label="Urządzenia online" value={N(n.devOn)} sub={`${N(n.devAll - n.devOn)} offline z ${N(n.devAll)}`} />
      <Kpi
        label="Alerty krytyczne"
        value={critN}
        valueStyle={critN ? { color: "#F58A8A" } : { color: "#EDEDEF" }}
        sub={`${openAlerts.length} nierozwiązanych łącznie`}
        live
      />
      <Kpi label="Obłożenie teraz" value={N(n.occSum)} unit={plural(n.occSum, PL.osoba)} sub={`${Math.round((n.occSum / Math.max(1, n.capOpen)) * 100)} % pojemności czynnych obiektów`} />
    </KpiStrip>
  );
}

function FinanceKpis() {
  const { network: n, sums: s } = useControl();
  return (
    <KpiStrip min={170} label="Finanse sieci (dane demonstracyjne)">
      <Kpi first label="Koszt energii dziś" tag="measured" value={ZL(n.eToday)} sub={`od 00:00, ${pluralN(n.measuredN, PL.obiekt)} z pomiarem`} />
      <Kpi label="Energia, grudzień" tag="measured" value={ZL(181920)} sub="plan 189 400 zł · −4,0 %" />
      <Kpi label="Oszczędności Q4" tag="measured" value={ZL(s.meas)} sub={`pomiar vs. linia bazowa; osobno ${ZLauto(s.est)} szacowanych`} live />
      <Kpi label="Dodatkowy przychód Q4" tag="measured" value={ZL(s.rev)} sub="sprzedaż niewykorzystanych godzin" />
      <Kpi label="Zwrot nakładów Q4" tag="measured" value={N(s.roiM, 1) + " %"} sub={`${ZL(s.meas + s.rev)} z ${ZL(s.inv)} nakładów; prognoza na koniec Q4: ${N(s.roiF, 1)} %`} />
      <Kpi
        label="Możliwe oszczędności"
        tag="forecast"
        value={ZL(s.futSave) + "/mies."}
        sub={`+ ${ZL(s.futRev)}/mies. przychodu; ${pluralN(s.activeOpps, PL.rekomendacja)}`}
        style={{ background: KPI_HATCH }}
        live
      />
    </KpiStrip>
  );
}

function MapCard() {
  const { state, setUi, facs } = useControl();
  return (
    <section className="card" aria-labelledby="cc-demo-map-h">
      <div className="ch">
        <div className="row" style={sx("gap:10px")}>
          <h2 className="ct" id="cc-demo-map-h" style={{ margin: 0 }}>
            Duże obiekty MOSiR
          </h2>
          <span className="dim" style={sx("font-size:12px")}>
            schemat poglądowy (demo)
          </span>
        </div>
        <MapLegend />
      </div>
      <FacilityMap
        facs={facs}
        selected={state.mapSel}
        onPick={(id) => setUi({ mapSel: id })}
        panel={state.mapSel ? <MapSidePanel id={state.mapSel} onClose={() => setUi({ mapSel: "" })} /> : null}
      />
    </section>
  );
}

/** Nagłówek sekcji z danymi demonstracyjnymi (duże obiekty MOSiR, energia, finanse) — domyślnie zwinięta, żeby pulpit był czytelny. */
function DemoSection({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <div className="row" style={sx("gap:10px;flex-wrap:wrap;margin-top:8px")}>
      <button type="button" className="btn bsm" aria-expanded={open} onClick={onToggle}>
        {open ? "Zwiń" : "Pokaż"}
      </button>
      <h2 className="ct" style={{ margin: 0 }}>
        Energia, finanse i duże obiekty MOSiR
      </h2>
      <DemoTag />
      <span className="dim" style={sx("font-size:12px")}>
        model docelowy integracji z automatyką budynków — dane demonstracyjne
      </span>
    </div>
  );
}

export function CommandCenter() {
  const live = useLiveNetwork();
  const [demoOpen, setDemoOpen] = useState(false);
  return (
    <div style={sx("display:flex;flex-direction:column;gap:16px;min-width:0")}>
      <Header facN={live.data ? live.data.catalog.facilities.length : null} />
      <LiveKpis data={live.data ?? null} />
      <LiveMapCard data={live.data ?? null} loading={live.loading} />
      <DemoSection open={demoOpen} onToggle={() => setDemoOpen((v) => !v)} />
      {demoOpen && <DemoBody />}
      <PilotNetwork />
    </div>
  );
}

function DemoBody() {
  return (
    <>
      <NetworkKpis />
      <FinanceKpis />
      <div style={sx("display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start")}>
        <div style={sx("flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:16px")}>
          <MapCard />
          <ConsumptionChart />
        </div>
        <div style={sx("flex:1 1 340px;min-width:0;display:flex;flex-direction:column;gap:16px")}>
          <OpportunitiesCard />
          <AttentionCard />
        </div>
      </div>
      <FacilitiesTable />
    </>
  );
}
