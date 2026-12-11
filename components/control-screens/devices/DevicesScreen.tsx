"use client";

/**
 * Ekran „Urządzenia” SPORTGRID CONTROL (G3) — 1:1 z projektu (Main.dc.html, is.devices):
 * KPI, filtry, tabela 17 urządzeń demonstracyjnych (symulacja w przeglądarce, dane z lib/demo/control).
 * Pod nią: fizyczne sterowniki ESP32 z backendu (GET /api/v1/control/devices, plakietka „Fizyczne ESP32”)
 * oraz dotychczasowe panele systemu (urządzenia pilotażu i „Dziennik zdarzeń” — e2e staff.spec).
 */
import { DevicesPanel, EventsPanel } from "@/components/ops/DevicesAndEvents";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { Card, Dot, Input, Kpi, KpiStrip, Legacy, PageHead, RowLink, Screen, Select, SrOnly, TableScroll, href, sx, useControl, RowTh } from "@/components/control-ui";
import { useCatalog } from "@/lib/client/catalog";
import { DEVICES } from "@/lib/demo/control/data";
import { N } from "@/lib/demo/control/format";
import { devRowView } from "@/lib/demo/control/state";
import { RealEsp32Card } from "./RealEsp32Card";

/** Opcje filtrów — kolejność i teksty z projektu. */
const FAC_OPTS: [string, string][] = [
  ["all", "Wszystkie obiekty"],
  ["aqua", "Aqua Lublin"],
  ["h2o", "Strefa H2O"],
  ["ice", "Icemania"],
  ["globus", "Hala Globus"],
  ["csr", "CSR Łabędzia"],
  ["arena", "Arena Lublin"],
  ["bys", "Stadion Bystrzyca"],
];
const CAT_OPTS = ["Oświetlenie", "Wentylacja", "Ogrzewanie", "Pompy obiegowe", "Chłodnictwo", "Woda", "Liczniki energii", "Kontrola dostępu", "Bramki"];

export function DevicesScreen() {
  const ctl = useControl();
  const { state, devs, fname, network } = ctl;
  const q = state.dq.trim().toLowerCase();
  const rows = devs
    .filter((d) => (state.dFac === "all" || d.fac === state.dFac) && (state.dCat === "all" || d.cat === state.dCat) && (!q || (d.id + " " + d.name).toLowerCase().includes(q)))
    .map((d) => devRowView(d, fname));
  const ctlN = devs.filter((d) => d.ctl === "control" || d.ctl === "approval").length;
  const lockedN = devs.filter((d) => d.ctl === "locked").length;

  return (
    <Screen>
      <PageHead demo title="Urządzenia" sub="Istniejąca automatyka budynkowa i bramki ESP32 w jednym rejestrze" style={{ alignItems: "flex-start" }} />
      <KpiStrip label="Podsumowanie urządzeń">
        <Kpi first label="Wszystkie" value={N(network.devAll)} sub="w 7 obiektach" />
        <Kpi label="Online" value={N(network.devOn)} sub="komunikacja w normie" />
        <Kpi label="Offline" value={N(network.devAll - network.devOn)} valueStyle={{ color: "#F0B45C" }} sub="w tym 12 na Stadionie Bystrzyca" />
        <Kpi label="Sterowalne (demo)" value={String(ctlN)} sub="niekrytyczne, zatwierdzone" />
        <Kpi label="Zablokowane" value={String(lockedN)} sub="krytyczne, tylko lokalnie" />
      </KpiStrip>

      <div className="row" style={sx("gap:10px;flex-wrap:wrap")}>
        <SrOnly as="label" htmlFor="dq">
          Szukaj urządzenia
        </SrOnly>
        <Input id="dq" type="search" style={{ width: 240, maxWidth: "100%" }} placeholder="Nazwa lub identyfikator…" value={state.dq} onChange={(e) => ctl.setUi({ dq: e.target.value })} />
        <SrOnly as="label" htmlFor="dfac">
          Obiekt
        </SrOnly>
        <Select id="dfac" style={{ width: 190, maxWidth: "100%" }} value={state.dFac} onChange={(e) => ctl.setUi({ dFac: e.target.value })}>
          {FAC_OPTS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <SrOnly as="label" htmlFor="dcat">
          Kategoria
        </SrOnly>
        <Select id="dcat" style={{ width: 190, maxWidth: "100%" }} value={state.dCat} onChange={(e) => ctl.setUi({ dCat: e.target.value })}>
          <option value="all">Wszystkie kategorie</option>
          {CAT_OPTS.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
        <span className="cnt" style={{ marginLeft: "auto" }} role="status" aria-live="polite">
          {rows.length} z {DEVICES.length} urządzeń demonstracyjnych
        </span>
      </div>

      <Card>
        <TableScroll minWidth={1240} caption="Urządzenia demonstracyjne" label="Tabela urządzeń demonstracyjnych">
          <thead>
            <tr>
              <th scope="col" style={{ width: "22%" }}>
                Urządzenie
              </th>
              <th scope="col" style={{ width: "10%" }}>
                Obiekt
              </th>
              <th scope="col" style={{ width: "9%" }}>
                Kategoria
              </th>
              <th scope="col" style={{ width: "9%" }}>
                Protokół
              </th>
              <th scope="col" style={{ width: "8%" }}>
                Połączenie
              </th>
              <th scope="col" style={{ width: "8%" }}>
                Ostatnio
              </th>
              <th scope="col" style={{ width: "10%" }}>
                Stan pracy
              </th>
              <th scope="col" style={{ width: "6%", textAlign: "right" }}>
                Moc
              </th>
              <th scope="col" style={{ width: "9%" }}>
                Uprawnienia
              </th>
              <th scope="col" style={{ width: "9%" }}>
                Automatyzacja
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d.id}>
                <RowTh>
                  <div style={sx("display:flex;flex-direction:column;gap:1px")}>
                    <RowLink href={href.device(d.id)} style={{ whiteSpace: "normal" }}>
                      {d.name}
                    </RowLink>
                    <span className="row" style={{ gap: 6 }}>
                      <span className="mono" style={sx("font-size:11px;color:#8A8A93;font-weight:400")}>
                        {d.id}
                      </span>
                      {d.hasKind && (
                        <span className="tag" style={sx("color:#C9C9CF;border-color:#3A3A40")}>
                          {d.kindL}
                        </span>
                      )}
                    </span>
                  </div>
                </RowTh>
                <td>{d.fac}</td>
                <td className="mut">{d.cat}</td>
                <td className="mut">{d.proto}</td>
                <td>
                  <span className="row" style={{ gap: 6 }}>
                    <Dot css={d.onlDot} />
                    {d.onl}
                  </span>
                </td>
                <td className="mono dim" style={{ fontSize: 12 }}>
                  {d.last}
                </td>
                <td style={sx(d.stS)}>{d.stL}</td>
                <td className="mono" style={{ textAlign: "right" }}>
                  {d.kw}
                </td>
                <td style={sx("font-size:12px", d.ctlS)}>{d.ctl}</td>
                <td className="mut" style={sx("font-size:12px;white-space:normal;min-width:140px")}>
                  {d.auto}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={10} style={{ padding: 24, textAlign: "center", color: "#8A8A93" }}>
                  Brak urządzeń spełniających filtry.
                </td>
              </tr>
            )}
          </tbody>
        </TableScroll>
      </Card>
      <p className="dim" style={{ fontSize: 12 }}>
        Prototyp pokazuje wybrane urządzenia demonstracyjne z łącznej liczby {N(network.devAll)}. Stany i pomiary są symulowane.
      </p>

      <RealEsp32Card />
      <SystemPanels />
    </Screen>
  );
}

/** Dotychczasowe panele systemu (dane pilotażu z backendu) — w Legacy, bez zmian w komponentach współdzielonych. */
function SystemPanels() {
  const catalog = useCatalog();
  return (
    <section aria-labelledby="sys-dev-h" style={sx("display:flex;flex-direction:column;gap:10px")}>
      <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
        <h2 id="sys-dev-h" className="ct" style={{ margin: 0 }}>
          Urządzenia pilotażu i dziennik zdarzeń
        </h2>
        <span className="dim" style={{ fontSize: 12 }}>
          dane z systemu, odświeżanie co 5 s
        </span>
      </div>
      <Legacy>
        {catalog.loading ? (
          <SkeletonList rows={4} />
        ) : catalog.error ? (
          <ErrorState error={catalog.error} onRetry={catalog.refetch} />
        ) : (
          <div className="space-y-5">
            <DevicesPanel facilities={catalog.data!.facilities} />
            <EventsPanel facilities={catalog.data!.facilities} />
          </div>
        )}
      </Legacy>
    </section>
  );
}
