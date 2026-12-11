"use client";

import { Btn, CardHead, href, PageHead, RowTh, Screen, Seg, sx, TableScroll, useControl, useScreenTitle } from "@/components/control-ui";
import { CAL, MAINT } from "@/lib/demo/control/data";

// G6: Przeglądy i gwarancje — 1:1 z projektu (lista / kalendarz grudnia 2026), dane DEMO.

const flagCss = (l: string) => (l === "crit" ? "color:#F58A8A" : l === "warn" ? "color:#F0B45C" : "color:#8A8A93");
const evCss = (l: string) => (l === "crit" ? "border-left:2px solid #F06363" : l === "warn" ? "border-left:2px solid #E8A33D" : "border-left:2px solid #6B6B73");
const WEEKDAYS = ["Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"] as const;
const WEEKDAYS_FULL = ["poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"] as const;
/** DEMO: „dziś” w danych demonstracyjnych (prototyp: 10 grudnia 2026). */
const DEMO_TODAY = 10;

/**
 * 35 komórek, tydzień od poniedziałku. 1 grudnia 2026 to wtorek → indeks i = dzień i.
 * Poprawka prototypu: tam dzień = i−1, przez co 1.12 wypadał w środę (przesunięcie o jeden dzień).
 */
const CAL_DAYS = Array.from({ length: 35 }, (_, i) => {
  const dn = i;
  const inM = dn >= 1 && dn <= 31;
  return {
    i,
    dn,
    inM,
    ev: inM ? CAL.filter((e) => e[0] === dn) : [],
    s: dn === DEMO_TODAY ? "background:#151518;box-shadow:inset 0 0 0 1px #3A3A40" : inM ? "" : "background:transparent",
    nS: dn === DEMO_TODAY ? "color:#EDEDEF;font-weight:600" : "color:#8A8A93",
  };
});

export function MaintenanceScreen() {
  useScreenTitle("Przeglądy i gwarancje");
  const ctl = useControl();
  const view = ctl.state.mView;
  return (
    <Screen>
      <PageHead
        title="Przeglądy i gwarancje"
        sub="Rejestr urządzeń, gwarancje, przeglądy i historia serwisowa"
        demo
        actions={
          <Seg
            label="Widok"
            items={[
              { k: "list", l: "Lista" },
              { k: "cal", l: "Kalendarz" },
            ]}
            value={view}
            onChange={(k) => ctl.setUi({ mView: k })}
          />
        }
      />
      <div className="card" style={sx("padding:12px 14px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border-color:rgba(232,163,61,.35)")}>
        <div style={sx("display:flex;flex-direction:column;gap:2px")}>
          <span style={sx("font-weight:600")}>Icemania: zewnętrzny przegląd agregatu CH-1 za 6 800 zł jest zbędny</span>
          <span className="mut" style={sx("font-size:12px")}>
            Gwarancja do 28.02.2027 obejmuje przegląd w ASO. Zmień zlecenie przed 15.01.2027.
          </span>
        </div>
        <Btn variant="primary" onClick={() => ctl.go(href.optimization(), { oppSel: "o8" })}>
          Wykorzystaj gwarancję
        </Btn>
      </div>

      {view === "list" ? (
        <div className="card">
          <TableScroll minWidth={900} label="Rejestr urządzeń i gwarancji">
            <thead>
              <tr>
                <th scope="col" style={{ width: "16%" }}>
                  Urządzenie
                </th>
                <th scope="col" style={{ width: "10%" }}>
                  Obiekt
                </th>
                <th scope="col" style={{ width: "10%" }}>
                  Gwarancja do
                </th>
                <th scope="col" style={{ width: "16%" }}>
                  Warunki gwarancji
                </th>
                <th scope="col" style={{ width: "10%" }}>
                  Następny przegląd
                </th>
                <th scope="col" style={{ width: "9%" }}>
                  Koszt
                </th>
                <th scope="col" style={{ width: "11%" }}>
                  Wykonawca
                </th>
                <th scope="col" style={{ width: "9%" }}>
                  Historia
                </th>
                <th scope="col" style={{ width: "9%" }}>
                  Uwagi
                </th>
              </tr>
            </thead>
            <tbody>
              {MAINT.map((m) => (
                <tr key={m.eq}>
                  <RowTh style={sx("white-space:normal")}>{m.eq}</RowTh>
                  <td style={sx("white-space:normal")}>{ctl.fname(m.fac)}</td>
                  <td>
                    <div style={sx("display:flex;flex-direction:column")}>
                      <span className="mono">{m.war}</span>
                      <span className="dim" style={sx("font-size:11px")}>
                        {m.left}
                      </span>
                    </div>
                  </td>
                  <td className="mut" style={sx("white-space:normal;font-size:12px")}>
                    {m.cond}
                  </td>
                  <td className="mono">{m.next}</td>
                  <td>{m.cost}</td>
                  <td className="mut" style={sx("white-space:normal")}>
                    {m.tech}
                  </td>
                  <td className="mut" style={sx("font-size:12px;white-space:normal")}>
                    {m.hist}
                  </td>
                  <td style={sx("white-space:normal;font-size:12px", flagCss(m.lvl))}>{m.flag}</td>
                </tr>
              ))}
            </tbody>
          </TableScroll>
        </div>
      ) : (
        <div className="card">
          <CardHead title="Grudzień 2026" />
          {/* na wąskim ekranie kalendarz przewija się w pudełku (min. 640 px), zamiast łamać słowa */}
          <div className="scr" tabIndex={0} role="region" aria-label="Kalendarz przeglądów, grudzień 2026" style={{ position: "relative", borderRadius: "0 0 8px 8px" }}>
            <div style={sx("display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:1px;background:#1A1A1E;border-radius:0 0 8px 8px;overflow:hidden;min-width:640px")}>
              {WEEKDAYS.map((d, i) => (
                <span key={d} className="lbl" style={sx("background:#111113;padding:6px 8px")}>
                  <abbr title={WEEKDAYS_FULL[i]} style={{ textDecoration: "none" }}>
                    {d}
                  </abbr>
                </span>
              ))}
              {CAL_DAYS.map((d) => (
                <div
                  key={d.i}
                  aria-current={d.dn === DEMO_TODAY ? "date" : undefined}
                  style={sx("background:#111113;min-height:92px;padding:6px 7px;display:flex;flex-direction:column;gap:4px;min-width:0", d.s)}
                >
                  <span className="mono" style={sx("font-size:11px", d.nS)}>
                    {d.inM ? d.dn : ""}
                    {d.inM && <span className="sgc-sr"> grudnia</span>}
                  </span>
                  {d.ev.map((e) => (
                    <span key={e[1]} style={sx("font-size:10.5px;line-height:1.3;padding:2px 5px;background:#18181B;border-radius:3px;color:#C9C9CF", evCss(e[2]))}>
                      {e[1]}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </Screen>
  );
}
