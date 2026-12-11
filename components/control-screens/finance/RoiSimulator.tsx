"use client";

// DEMO: „Symulator ROI kwartalnego” — 1:1 z projektu CONTROL (template.html 1770–1822, model 2565–2581).
// Założenia edytowalne (magazyn: state.roi / setRoi / resetRoi); brakujące wartości nie są zastępowane zerem.
import { CardHead, Kpi, KpiStrip, Lnk, RowTh, sx, useControl } from "@/components/control-ui";
import { roiModel, ROI_INPUTS } from "./fin";

export function RoiSimulator() {
  const { state, setRoi, resetRoi } = useControl();
  const r = state.roi;
  const m = roiModel(r);
  const ch = m.chart;

  return (
    <div style={sx("display:flex;flex-direction:column;gap:16px")}>
      <div style={sx("display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start")}>
        <section className="card" style={sx("flex:1 1 340px;min-width:0")} aria-labelledby="roi-in">
          <CardHead id="roi-in" title="Założenia (edytowalne)" right={<Lnk onClick={resetRoi}>Przywróć dane MOSiR</Lnk>} />
          <div style={sx("padding:12px 14px;display:flex;flex-direction:column;gap:10px")}>
            {ROI_INPUTS.map(([k, l, u]) => {
              const miss = m.rv[k] === null;
              const id = "roi-" + k;
              return (
                <div className="fld" key={k}>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <label className="fl" htmlFor={id}>
                      {l}
                    </label>
                    {miss && (
                      <span className="tag te" id={id + "-miss"}>
                        Nieznane
                      </span>
                    )}
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <input
                      id={id}
                      className="in mono"
                      style={miss ? sx("border-color:rgba(232,163,61,.6)") : undefined}
                      value={r[k]}
                      inputMode="decimal"
                      aria-invalid={miss || undefined}
                      aria-describedby={miss ? id + "-miss" : undefined}
                      onChange={(e) => setRoi({ [k]: e.target.value })}
                    />
                    <span className="dim" style={sx("font-size:12px;min-width:64px")}>
                      {u}
                    </span>
                  </div>
                </div>
              );
            })}
            <p className="dim" style={sx("font-size:11.5px;line-height:1.5")}>
              Korzyść mies. = (energia × cena + ciepło i woda) × redukcja + przychód dodatkowy − koszty dodatkowe. Scenariusze skalują redukcję i przychód.
            </p>
          </div>
        </section>

        <div style={sx("flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:16px")}>
          {!m.ok && (
            <div className="card" role="alert" style={sx("padding:12px 14px;border-color:rgba(232,163,61,.4);color:#F0B45C;font-size:12.5px")}>
              Brakujące dane: {m.missing.length}. Nieznane wartości nie są zastępowane zerem.
            </div>
          )}
          <KpiStrip min={150} label="Wynik scenariusza realistycznego">
            <Kpi first label="Korzyść miesięczna" tag="forecast" value={m.realBen} sub="scenariusz realistyczny" live />
            <Kpi label="Korzyść w 90 dni" value={m.real90} sub="przed odjęciem nakładów" />
            <Kpi label="Wynik netto po 90 dniach" value={m.realNet} valueStyle={sx(m.realNetS)} sub="po odjęciu kosztu integracji" />
            <Kpi label="Okres zwrotu" value={m.realPay} sub={m.perFac + " na obiekt"} />
          </KpiStrip>

          <div className="card scr" tabIndex={0} role="region" aria-label="Scenariusze ROI">
            <table className="t" style={{ minWidth: 640 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: "24%" }}>Scenariusz</th>
                  <th scope="col" style={{ width: "20%", textAlign: "right" }}>Korzyść mies.</th>
                  <th scope="col" style={{ width: "18%", textAlign: "right" }}>90 dni</th>
                  <th scope="col" style={{ width: "18%", textAlign: "right" }}>Netto po 90 dniach</th>
                  <th scope="col" style={{ width: "20%", textAlign: "right" }}>Zwrot</th>
                </tr>
              </thead>
              <tbody>
                {m.S.map((s) => {
                  const rs = s.real ? "background:#151518" : "";
                  return (
                    <tr key={s.l}>
                      <RowTh style={sx(rs)}>
                        <div style={sx("display:flex;flex-direction:column")}>
                          <span>{s.l}</span>
                          <span style={sx("font-size:11px;color:#8A8A93;font-weight:400")}>{s.k}</span>
                        </div>
                      </RowTh>
                      <td className="mono" style={sx("text-align:right", rs)}>
                        {s.ben}
                      </td>
                      <td className="mono" style={sx("text-align:right", rs)}>
                        {s.b90}
                      </td>
                      <td className="mono" style={sx("text-align:right", s.netS, rs)}>
                        {s.net}
                      </td>
                      <td className="mono" style={sx("text-align:right", rs)}>
                        {s.pay}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <section className="card" aria-labelledby="roi-chart">
            <CardHead
              id="roi-chart"
              title="Skumulowany wynik inwestycji, 12 mies."
              right={
                <div className="row" style={sx("gap:14px;font-size:11.5px;color:#A1A1AA")} aria-hidden="true">
                  <span className="row" style={{ gap: 6 }}>
                    <span style={sx("width:16px;border-top:1.5px dashed #6B6B73")} />
                    Ostrożny
                  </span>
                  <span className="row" style={{ gap: 6 }}>
                    <span style={sx("width:16px;height:2px;background:#EDEDEF")} />
                    Realistyczny
                  </span>
                  <span className="row" style={{ gap: 6 }}>
                    <span style={sx("width:16px;border-top:1.5px dashed #9DB8F5")} />
                    Optymistyczny
                  </span>
                </div>
              }
            />
            {ch && (
              <div style={sx("padding:14px 14px 16px")}>
                <div style={sx("position:relative;height:200px;margin:0 8px 22px 84px")}>
                  <span className="mono" style={sx("position:absolute;right:calc(100% + 10px);top:0;transform:translateY(-50%);font-size:10.5px;color:#8A8A93;white-space:nowrap")}>
                    {ch.yHi}
                  </span>
                  {/* poprawka: projekt łamał „0 zł” na dwie linie (brak white-space:nowrap) */}
                  <span className="mono" style={{ ...sx("position:absolute;right:calc(100% + 10px);transform:translateY(-50%);font-size:10.5px;color:#C9C9CF;white-space:nowrap"), top: ch.zy + "%" }}>
                    0 zł
                  </span>
                  <span className="mono" style={sx("position:absolute;right:calc(100% + 10px);top:100%;transform:translateY(-50%);font-size:10.5px;color:#8A8A93;white-space:nowrap")}>
                    {ch.yLo}
                  </span>
                  <span style={{ ...sx("position:absolute;left:0;right:0;height:1px;background:#3A3A40"), top: ch.zy + "%" }} />
                  <span style={sx("position:absolute;left:25%;top:0;bottom:0;border-left:1px dashed #2E2E33")} />
                  <span style={sx("position:absolute;left:calc(25% + 6px);top:2px;font-size:10.5px;color:#8A8A93")}>koniec I kwartału</span>
                  <svg
                    width="100%"
                    height="200"
                    viewBox="0 0 720 200"
                    preserveAspectRatio="none"
                    style={sx("position:absolute;inset:0;overflow:visible")}
                    role="img"
                    aria-label={`Skumulowany wynik inwestycji w trzech scenariuszach${ch.be ? "; " + ch.be.label : ""}`}
                  >
                    <path d={ch.c0} fill="none" stroke="#6B6B73" strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
                    <path d={ch.c2} fill="none" stroke="#9DB8F5" strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
                    <path d={ch.c1} fill="none" stroke="#EDEDEF" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                  </svg>
                  {ch.be && (
                    <>
                      <span
                        style={{
                          ...sx("position:absolute;width:11px;height:11px;border-radius:50%;background:#0A0A0B;border:2px solid #EDEDEF;transform:translate(-50%,-50%)"),
                          left: ch.be.left + "%",
                          top: ch.be.top + "%",
                        }}
                      />
                      <span
                        aria-hidden="true"
                        style={{
                          ...sx(
                            "position:absolute;transform:translate(-50%,-150%);font-size:11px;font-weight:600;white-space:nowrap;background:#111113;padding:1px 5px;border:1px solid #2E2E33;border-radius:4px",
                          ),
                          left: ch.be.left + "%",
                          top: ch.be.top + "%",
                        }}
                      >
                        {ch.be.label}
                      </span>
                    </>
                  )}
                  {[0, 3, 6, 9, 12].map((mm) => (
                    <span
                      key={mm}
                      className="mono"
                      style={{ ...sx("position:absolute;top:calc(100% + 6px);transform:translateX(-50%);font-size:10.5px;color:#8A8A93;white-space:nowrap"), left: (mm / 12) * 100 + "%" }}
                    >
                      {mm === 0 ? "Start" : mm + " mies."}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
