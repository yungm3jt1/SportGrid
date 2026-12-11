"use client";

/**
 * DEMO: „Przegląd obiektów” Centrum dowodzenia (Main.dc.html 735-773): filtr statusu (.seg), szukajka,
 * tabela sortowana (pierwsze kliknięcie: tekst/status rosnąco, liczby malejąco; ponowne odwraca).
 * Filtry i sortowanie trzymane w magazynie (tq/tSt/sortK/sortDir) — przeżywają nawigację jak w prototypie.
 */
import { Bar, Empty, RowLink, RowTh, Seg, SortTh, SrOnly, StatusLabel, TableScroll, sx, useControl } from "@/components/control-ui";
import { href } from "@/components/control-ui/routes";
import { STORD } from "@/lib/demo/control/constants";
import type { ControlUi, FacView } from "@/lib/demo/control/state";

type SortK = ControlUi["sortK"];
type StF = ControlUi["tSt"];

const ST_FILTERS: [StF, string][] = [
  ["all", "Wszystkie"],
  ["ok", "Działa"],
  ["warn", "Ostrzeżenie"],
  ["crit", "Krytyczne"],
  ["closed", "Zamknięte"],
  ["offline", "Brak komunikacji"],
];

const COLS: { k: SortK; l: string; w: string; right?: boolean }[] = [
  { k: "name", l: "Obiekt", w: "20%" },
  { k: "type", l: "Typ", w: "13%" },
  { k: "st", l: "Status", w: "15%" },
  { k: "occN", l: "Obłożenie", w: "15%" },
  { k: "kwN", l: "Moc teraz", w: "10%", right: true },
  { k: "costN", l: "Koszt dziś", w: "11%", right: true },
  { k: "devN", l: "Urządzenia", w: "9%", right: true },
  { k: "alerts", l: "Alerty", w: "7%", right: true },
];

function sortRows(rows: FacView[], k: SortK, d: 1 | -1): FacView[] {
  return rows.slice().sort((a, b) => {
    if (k === "name" || k === "type") return d * a[k].localeCompare(b[k], "pl");
    if (k === "st") return d * (STORD[a.st] - STORD[b.st]);
    return d * (a[k] - b[k]);
  });
}

export function FacilitiesTable() {
  const { state, setUi, facs } = useControl();
  const q = state.tq.trim().toLowerCase();
  const rows = sortRows(
    facs.filter((f) => (state.tSt === "all" || f.st === state.tSt) && (!q || (f.name + " " + f.type).toLowerCase().includes(q))),
    state.sortK,
    state.sortDir,
  );
  const sortBy = (k: SortK) =>
    setUi((s) => ({ sortK: k, sortDir: s.sortK === k ? (s.sortDir === 1 ? -1 : 1) : k === "name" || k === "type" || k === "st" ? 1 : -1 }));

  return (
    <section className="card" aria-labelledby="cc-tab-h">
      <div className="ch">
        <div className="row" style={sx("gap:10px")}>
          <h2 className="ct" id="cc-tab-h" style={{ margin: 0 }}>
            Przegląd obiektów
          </h2>
          <span className="cnt" aria-live="polite">
            {rows.length} z {facs.length}
          </span>
        </div>
        <div className="row" style={sx("gap:10px;flex-wrap:wrap")}>
          <Seg
            label="Filtr statusu obiektu"
            value={state.tSt}
            onChange={(k) => setUi({ tSt: k })}
            items={ST_FILTERS.map(([k, l]) => ({ k, l, n: String(k === "all" ? facs.length : facs.filter((f) => f.st === k).length) }))}
          />
          <SrOnly as="label" htmlFor="tq">
            Szukaj obiektu
          </SrOnly>
          <input
            id="tq"
            type="text"
            className="in"
            style={sx("width:200px;max-width:100%;height:28px")}
            placeholder="Szukaj obiektu…"
            value={state.tq}
            onChange={(e) => setUi({ tq: e.target.value })}
          />
        </div>
      </div>
      <TableScroll minWidth={980} caption="Przegląd obiektów sieci" label="Przegląd obiektów (tabela przewijana)">
        <thead>
          <tr>
            {COLS.map((c) => (
              <SortTh key={c.k} label={c.l} width={c.w} align={c.right ? "right" : "left"} active={state.sortK === c.k} dir={state.sortDir} onSort={() => sortBy(c.k)} />
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <RowTh>
                <RowLink href={href.facility(r.id)}>{r.name}</RowLink>
              </RowTh>
              <td style={{ color: "#A1A1AA" }}>{r.type}</td>
              <td>
                <StatusLabel st={r.st} label={r.stL} />
              </td>
              <td>
                <div className="row" style={sx("gap:8px")}>
                  <span className="mono" style={sx("min-width:86px")}>
                    {r.occTxt}
                  </span>
                  <Bar pct={r.occPct ?? 0} style={sx("flex:1;max-width:70px")} />
                </div>
              </td>
              <td className="mono" style={{ textAlign: "right" }}>
                {r.kwTxt}
              </td>
              <td className="mono" style={{ textAlign: "right" }}>
                {r.costTxt}
              </td>
              <td className="mono" style={{ textAlign: "right" }}>
                {r.devTxt}
              </td>
              <td className="mono" style={{ textAlign: "right", ...sx(r.alertsStyle) }}>
                {r.alerts}
              </td>
            </tr>
          ))}
        </tbody>
      </TableScroll>
      {rows.length === 0 && <Empty>Brak obiektów spełniających kryteria</Empty>}
    </section>
  );
}
