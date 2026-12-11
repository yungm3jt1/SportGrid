"use client";

import { useMemo } from "react";
import { ScheduleBoard } from "@/components/schedule/ScheduleBoard";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";
import { Btn, CardHead, href, Legacy, PageHead, RowTh, Screen, sx, TableScroll, TabLinks, useControl, useScreenTitle } from "@/components/control-ui";
import type { FacView } from "@/lib/demo/control/state";

// G6: Obłożenie i rezerwacje — ekran 1:1 z projektu (heatmapa + rezerwacje dziś, dane DEMO)
// oraz zakładka „Harmonogram zbiorczy” z realnym ScheduleBoard (blokady, obsługa 409) z API pilotażu.

const HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22] as const;
const GRID = "display:grid;grid-template-columns:150px repeat(17,minmax(0,1fr)) 110px;gap:3px;align-items:center";

/** DEMO: rezerwacje dziś (prototyp, oc.res). */
const RES: readonly (readonly [string, string, string, string, string])[] = [
  ["17:00–18:30", "Hala Globus", "Klub siatkarski, trening", "Na wyłączność", "Zakończona"],
  ["18:30–20:30", "Hala Globus", "Liga amatorska, futsal", "Na wyłączność", "Zakończona"],
  ["20:00–21:00", "Aqua Lublin", "Tory 4–6, klub pływacki", "Na wyłączność", "W trakcie"],
  ["21:00–22:00", "Icemania", "Ślizgawka publiczna", "Bilety indywidualne", "W trakcie"],
  ["06:00–08:00 (jutro)", "Aqua Lublin", "Tory 1–3", "Wolne do sprzedaży", "Rekomendacja o7"],
];

/** Wartości heatmapy wg wzoru prototypu (occRows): sinus wg godziny i położenia obiektu na mapie. */
function occCells(f: FacView): number[] {
  return HOURS.map((h) => {
    if (f.st === "closed") return h >= 17 && h < 20 ? 6 : 0;
    let v = Math.round(50 + 35 * Math.sin((h - 9) / 3.6 + f.raw.x / 10) + (h >= 16 && h <= 20 ? 22 : 0) - (h < 8 ? 28 : 0));
    if (f.id === "aqua" && h >= 6 && h < 8) v = 14;
    if (f.id === "globus" && h >= 21) v = 0;
    return Math.max(0, Math.min(100, v));
  });
}

const cellCss = (v: number) => "background:rgba(237,237,239," + (0.05 + (v / 100) * 0.8).toFixed(2) + ");color:" + (v > 55 ? "#0A0A0B" : "#C9C9CF");

type OccTab = "today" | "schedule";
const TABS: readonly (readonly [OccTab, string])[] = [
  ["today", "Obłożenie dziś"],
  ["schedule", "Harmonogram zbiorczy"],
];

export function OccupancyScreen({ tab }: { tab: OccTab }) {
  useScreenTitle(tab === "schedule" ? "Harmonogram zbiorczy" : "Obłożenie i rezerwacje");
  return (
    <Screen>
      <PageHead title="Obłożenie i rezerwacje" sub="Wykorzystanie obiektów dziś wg godzin. Słabo wykorzystane okna to potencjalny przychód." demo={tab === "today"} />
      <TabLinks items={TABS} value={tab} hrefFor={(k) => (k === "today" ? href.occupancy() : href.schedule())} label="Widok obłożenia" />
      {tab === "today" ? <OccupancyToday /> : <ScheduleSection />}
    </Screen>
  );
}

function OccupancyToday() {
  const ctl = useControl();
  const rows = useMemo(() => ctl.facs.filter((f) => f.occ != null || f.st === "closed").map((f) => ({ f, cells: occCells(f) })), [ctl.facs]);
  return (
    <>
      <div className="card" style={sx("padding:12px 14px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border-color:#2E2E33")}>
        <div style={sx("display:flex;flex-direction:column;gap:2px")}>
          <span style={sx("font-weight:600")}>Tory 1–3 w Aqua Lublin, wt. i czw. 06:00–08:00: obłożenie 14 %</span>
          <span className="mut" style={sx("font-size:12px")}>
            Rekomendacja: sprzedaż rezerwacji na wyłączność klubom i szkołom, ok. +4 200 zł/mies. (szacunek)
          </span>
        </div>
        <Btn variant="primary" onClick={() => ctl.go(href.optimization(), { oppSel: "o7" })}>
          Zobacz rekomendację
        </Btn>
      </div>

      <div className="card">
        <CardHead
          title="Obłożenie dziś, % pojemności"
          right={
            <span className="dim" style={sx("font-size:12px")}>
              Dane z bramek i systemu rezerwacji
            </span>
          }
        />
        <div className="scr" tabIndex={0} role="region" aria-label="Obłożenie dziś wg godzin" style={{ position: "relative" }}>
          <div role="table" aria-label="Obłożenie dziś, % pojemności, wg godzin 6–22" style={sx("padding:12px 14px;min-width:900px")}>
            <div role="row" style={sx(GRID)}>
              <span role="columnheader">
                <span className="sgc-sr">Obiekt</span>
              </span>
              {HOURS.map((h) => (
                <span key={h} role="columnheader" className="mono" style={sx("font-size:10.5px;color:#8A8A93;text-align:center")}>
                  {h}
                </span>
              ))}
              <span role="columnheader" className="mono" style={sx("font-size:10.5px;color:#8A8A93;text-align:right")}>
                teraz
              </span>
            </div>
            {rows.map(({ f, cells }) => (
              <div key={f.id} role="row" style={sx(GRID, "margin-top:3px")}>
                <span role="rowheader" style={sx("font-size:12.5px")}>
                  {f.name}
                </span>
                {cells.map((v, i) => (
                  <span
                    key={i}
                    role="cell"
                    aria-label={`${HOURS[i]}:00 — ${v} %`}
                    className="mono"
                    style={sx("height:26px;border-radius:3px;display:flex;align-items:center;justify-content:center;font-size:10px", cellCss(v))}
                  >
                    {v}
                  </span>
                ))}
                <span role="cell" className="mono" style={sx("font-size:11.5px;text-align:right;color:#A1A1AA")}>
                  {f.occTxt}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <CardHead title="Rezerwacje dziś" />
        <TableScroll minWidth={720} label="Rezerwacje dziś">
          <thead>
            <tr>
              <th scope="col" style={{ width: "16%" }}>
                Godziny
              </th>
              <th scope="col" style={{ width: "18%" }}>
                Obiekt
              </th>
              <th scope="col" style={{ width: "30%" }}>
                Najemca
              </th>
              <th scope="col" style={{ width: "18%" }}>
                Rodzaj
              </th>
              <th scope="col" style={{ width: "18%" }}>
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {RES.map((r) => (
              <tr key={r[0] + r[2]}>
                <RowTh style={{ fontWeight: 400 }}>
                  <span className="mono">{r[0]}</span>
                </RowTh>
                <td>{r[1]}</td>
                <td>{r[2]}</td>
                <td className="mut">{r[3]}</td>
                <td>{r[4]}</td>
              </tr>
            ))}
          </tbody>
        </TableScroll>
      </div>
    </>
  );
}

/** Realny harmonogram zbiorczy (API pilotażu): okna MOSiR i serwis; konflikty 409 obsługuje ScheduleBoard. */
function ScheduleSection() {
  const catalog = useCatalog();
  return (
    <Legacy>
      <p className="mb-4 text-sm text-ink-muted">
        Dane pilotażu z systemu rezerwacji: warstwa szkoły i MOSiR dla obiektów pilotażowych. Okna MOSiR i serwis dodaje operator; zajęcia szkolne — szkoła.
      </p>
      {catalog.loading ? (
        <SkeletonList rows={4} />
      ) : catalog.error ? (
        <ErrorState error={catalog.error} onRetry={catalog.refetch} />
      ) : (
        <ScheduleBoard facilities={catalog.data!.facilities} allowedTypes={["OPERATOR", "MAINTENANCE"]} />
      )}
    </Legacy>
  );
}
