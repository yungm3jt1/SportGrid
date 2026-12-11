"use client";

/**
 * Automatyzacje (G4) — ekran 1:1 z projektu SPORTGRID CONTROL (template.html, is.automations).
 * Górna część = reguły DEMO z magazynu (symulacja w przeglądarce); pod nią realne automatyzacje
 * fizycznych ESP32 z /api/v1/control/automations (RealAutomations) — edytowalne przez prawdziwe API.
 */
import { Btn, Card, PageHead, Screen, SrOnly, TableScroll, Toggle, sx, useControl } from "@/components/control-ui";
import { TPL, type TplKey } from "@/lib/demo/control/constants";
import { ZL, plural } from "@/lib/demo/control/format";
import type { AutoRes } from "@/lib/demo/control/types";
import { RealAutomations } from "./RealAutomations";

/** Kropka i etykieta wyniku ostatniego wykonania (a.resDot / a.resL z prototypu). */
const RES: Record<AutoRes, [string, string]> = {
  ok: ["background:#46C28E", "Wykonano"],
  fail: ["background:#F06363", "Błąd"],
  new: ["background:#7AA2F7", "Nowa"],
  off: ["background:#52525B", "Wyłączona"],
};
const resOf = (r: AutoRes) => RES[r] ?? RES.off;

const SEL_ROW = "background:#161619";
const HEAD_CELL = "font-weight:600;font-size:11px;color:#8A8A93;padding-top:1px";

export function AutomationsScreen() {
  const ctl = useControl();
  const { state, fname } = ctl;
  const autos = state.autos;
  const sel = autos.find((a) => a.id === state.autoSel) ?? autos[0];
  const active = autos.filter((a) => a.on);
  const impactSum = active.reduce((x, a) => x + a.impact, 0);
  const hist = sel ? (state.ahist[sel.id] ?? []) : [];

  // szablon → szkic: oświetlenie z OSW-HG-01, wentylacja z AHU-HG-1, pozostałe bez urządzenia (jak w prototypie)
  const fromTpl = (k: TplKey) => ctl.newDraft(k, "globus", k === "light" ? "OSW-HG-01" : k === "vent" ? "AHU-HG-1" : "");

  return (
    <Screen>
      <PageHead
        title="Automatyzacje"
        demo
        sub={
          <>
            {active.length} {plural(active.length, ["aktywna", "aktywne", "aktywnych"])} z {autos.length} · prognozowany wpływ aktywnych reguł: {ZL(impactSum)}/mies.
          </>
        }
        actions={
          <Btn variant="primary" onClick={() => ctl.newDraft("light", "globus", "OSW-HG-01")}>
            Nowa automatyzacja
          </Btn>
        }
      />

      <Card style={sx("padding:12px 14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap")} role="group" aria-labelledby="sgc-au-tpl">
        <span className="lbl" id="sgc-au-tpl" style={sx("margin-right:4px")}>
          Szablony
        </span>
        {(Object.keys(TPL) as TplKey[]).map((k) => (
          <Btn key={k} size="sm" onClick={() => fromTpl(k)}>
            {TPL[k].label}
          </Btn>
        ))}
      </Card>

      <div style={sx("display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start")}>
        <div className="card" style={sx("flex:999 1 560px;min-width:0;overflow:hidden")}>
          <TableScroll minWidth={760} caption="Reguły automatyzacji (dane demonstracyjne)">
            <thead>
              <tr>
                <th scope="col" style={{ width: "6%" }}>
                  Stan
                </th>
                <th scope="col" style={{ width: "30%" }}>
                  Reguła
                </th>
                <th scope="col" style={{ width: "22%" }}>
                  Wyzwalacz
                </th>
                <th scope="col" style={{ width: "16%" }}>
                  Ostatnie wykonanie
                </th>
                <th scope="col" style={{ width: "14%", textAlign: "right" }}>
                  Wpływ
                </th>
                <th scope="col" style={{ width: "12%" }}>
                  Wynik
                </th>
              </tr>
            </thead>
            <tbody>
              {autos.map((a) => {
                const on = sel?.id === a.id;
                const rowS = on ? SEL_ROW : "";
                const [dot, resL] = resOf(a.res);
                return (
                  <tr key={a.id} style={sx(rowS)}>
                    <td style={sx(rowS)}>
                      <Toggle on={a.on} onChange={() => ctl.toggleAuto(a.id)} label={"Włącz lub wyłącz: " + a.name} />
                    </td>
                    <th scope="row" style={sx("text-align:left;font-weight:500;padding:8px 12px;border-bottom:1px solid #1A1A1E", rowS)}>
                      <div style={sx("display:flex;flex-direction:column;gap:1px")}>
                        <button type="button" className="rl" aria-pressed={on} onClick={() => ctl.setUi({ autoSel: a.id })}>
                          {a.name}
                        </button>
                        <span style={sx("font-size:11.5px;color:#8A8A93;font-weight:400")}>{fname(a.fac)}</span>
                      </div>
                    </th>
                    <td className="mut" style={sx("white-space:normal", rowS)}>
                      {a.when}
                    </td>
                    <td className="mono dim" style={sx("font-size:12px", rowS)}>
                      {a.last}
                    </td>
                    <td className="mono" style={sx("text-align:right", rowS)}>
                      {a.impact ? ZL(a.impact) + "/mies." : "nie dotyczy"}
                    </td>
                    <td style={sx(rowS)}>
                      <span className="row" style={sx("gap:6px")}>
                        <span className="dot" aria-hidden="true" style={sx(dot)} />
                        {resL}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableScroll>
        </div>

        {sel && (
          <section className="card" style={sx("flex:1 1 360px;min-width:0")} aria-labelledby="sgc-au-sel">
            <div className="ch">
              <div style={sx("display:flex;flex-direction:column")}>
                <h2 className="ct" id="sgc-au-sel" style={{ margin: 0 }}>
                  {sel.name}
                </h2>
                <span className="dim" style={sx("font-size:11.5px")}>
                  {fname(sel.fac)}
                </span>
              </div>
            </div>
            <div style={sx("padding:14px;display:flex;flex-direction:column;gap:10px")}>
              <dl style={sx("display:grid;grid-template-columns:56px 1fr;gap:8px 10px;font-size:12.5px;margin:0")}>
                <dt className="mono" style={sx(HEAD_CELL)}>
                  GDY
                </dt>
                <dd style={{ margin: 0 }}>{sel.when}</dd>
                <dt className="mono" style={sx(HEAD_CELL)}>
                  JEŻELI
                </dt>
                <dd style={{ margin: 0 }}>{sel.cond}</dd>
                <dt className="mono" style={sx(HEAD_CELL)}>
                  TO
                </dt>
                <dd style={{ margin: 0 }}>{sel.then}</dd>
              </dl>
              <div className="kvl">
                <span className="mut">Zatwierdzenie przed wykonaniem</span>
                <span>{sel.appr ? "Tak, przed każdym wykonaniem" : "Nie"}</span>
              </div>
              <div className="kvl">
                <span className="mut">Wpływ finansowy</span>
                <span className="row" style={sx("gap:6px")}>
                  <span className="mono">{sel.impact ? ZL(sel.impact) + "/mies. (prognoza)" : "Brak bezpośredniego wpływu kosztowego"}</span>
                </span>
              </div>
            </div>
            <div className="ch" style={sx("border-top:1px solid #222226")}>
              <h3 className="ct" style={{ margin: 0 }}>
                Historia wykonań
              </h3>
            </div>
            {hist.length ? (
              <ol style={{ listStyle: "none", margin: 0, padding: 0 }} aria-label={"Historia wykonań: " + sel.name}>
                {hist.map((h, i) => (
                  <li key={i} style={sx("padding:10px 14px;border-bottom:1px solid #1A1A1E;display:flex;gap:10px;align-items:flex-start")}>
                    <span className="dot" aria-hidden="true" style={sx("margin-top:5px", h[3] === "ok" ? "background:#46C28E" : "background:#F06363")} />
                    <div style={sx("display:flex;flex-direction:column;gap:3px;min-width:0;flex:1")}>
                      <span className="mono dim" style={sx("font-size:11px")}>
                        {h[0]}
                        <SrOnly>{h[3] === "ok" ? " — wykonano" : " — błąd"}</SrOnly>
                      </span>
                      <span style={sx("font-size:12px")}>
                        <span className="dim">Dlaczego: </span>
                        {h[1]}
                      </span>
                      <span style={sx("font-size:12px")}>
                        <span className="dim">Co się stało: </span>
                        {h[2]}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <div style={sx("padding:14px;color:#8A8A93;font-size:12.5px")}>Reguła nie była jeszcze uruchamiana</div>
            )}
          </section>
        )}
      </div>

      <RealAutomations />
    </Screen>
  );
}
