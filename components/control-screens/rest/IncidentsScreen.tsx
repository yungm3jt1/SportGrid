"use client";

import { Btn, PageHead, RowTh, Screen, sx, TableScroll, useControl, useScreenTitle } from "@/components/control-ui";
import { N, plural } from "@/lib/demo/control/format";

// G6: Awarie i zgłoszenia — 1:1 z projektu; zgłoszenia DEMO ze wspólnego magazynu (nowe powstają z alertów).

const priCss = (p: string) => (p === "Krytyczny" ? "color:#F58A8A" : p === "Wysoki" ? "color:#F0B45C" : "color:#C9C9CF");
const stCss = (s: string) => (s === "Zamknięte" ? "color:#85858E" : "color:#EDEDEF");

/** Poprawka liczebnika prototypu („3 otwartych zgłoszeń” → „3 otwarte zgłoszenia”). */
const OPEN_FORMS = ["otwarte zgłoszenie", "otwarte zgłoszenia", "otwartych zgłoszeń"] as const;

export function IncidentsScreen() {
  useScreenTitle("Awarie i zgłoszenia");
  const ctl = useControl();
  const tickets = ctl.state.tickets;
  const openN = tickets.filter((t) => t.st !== "Zamknięte").length;
  return (
    <Screen>
      <PageHead
        title="Awarie i zgłoszenia"
        sub={
          <span aria-live="polite">
            {N(openN)} {plural(openN, OPEN_FORMS)}. Zgłoszenia tworzysz też bezpośrednio z alertu.
          </span>
        }
        demo
      />
      <div className="card">
        <TableScroll minWidth={1040} label="Zgłoszenia awarii">
          <thead>
            <tr>
              <th scope="col" style={{ width: "8%" }}>
                Nr
              </th>
              <th scope="col" style={{ width: "24%" }}>
                Zgłoszenie
              </th>
              <th scope="col" style={{ width: "12%" }}>
                Obiekt
              </th>
              <th scope="col" style={{ width: "9%" }}>
                Priorytet
              </th>
              <th scope="col" style={{ width: "14%" }}>
                Przypisano
              </th>
              <th scope="col" style={{ width: "9%" }}>
                Status
              </th>
              <th scope="col" style={{ width: "9%" }}>
                Termin
              </th>
              <th scope="col" style={{ width: "15%" }}>
                Koszt
              </th>
            </tr>
          </thead>
          <tbody>
            {tickets.map((t) => (
              <tr key={t.id}>
                <RowTh>
                  <span className="mono">{t.id}</span>
                </RowTh>
                <td style={sx("white-space:normal")}>
                  <div style={sx("display:flex;flex-direction:column")}>
                    <span>{t.title}</span>
                    <span className="dim" style={sx("font-size:11.5px")}>
                      {t.src} · {t.created}
                    </span>
                  </div>
                </td>
                <td>{ctl.fname(t.fac)}</td>
                <td style={sx(priCss(t.pri))}>{t.pri}</td>
                <td className="mut">{t.who}</td>
                <td style={sx(stCss(t.st))}>{t.st}</td>
                <td className="mono">{t.due}</td>
                <td>
                  <div className="row" style={sx("justify-content:space-between;gap:8px")}>
                    <span className="mut" style={sx("font-size:12px")}>
                      {t.cost}
                    </span>
                    {t.st !== "Zamknięte" && (
                      <Btn size="sm" onClick={() => ctl.closeTicket(t.id)} aria-label={`Zamknij zgłoszenie ${t.id}`}>
                        Zamknij
                      </Btn>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </TableScroll>
      </div>
    </Screen>
  );
}
