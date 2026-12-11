"use client";

// DEMO: zakładki „Przegląd” i „Porównanie obiektów” ekranu Finanse — 1:1 z projektu CONTROL (template.html 1688–1768, 1824–1842).
import Link from "next/link";
import { useMemo } from "react";
import { CardHead, href, RowLink, RowTh, sx, Tag, useControl } from "@/components/control-ui";
import { ZL } from "@/lib/demo/control/format";
import { finTotals, finViews, MONTH_BARS } from "./fin";

const TOT = finTotals();

/** Przegląd: wykres kosztów mediów 2026, podsumowanie listopada, tabela kosztów i przychodów wg obiektu. */
export function FinOverview() {
  const { fname } = useControl();
  const fins = useMemo(() => finViews(fname), [fname]);
  return (
    <div style={sx("display:flex;flex-direction:column;gap:16px")}>
      <div style={sx("display:flex;flex-wrap:wrap;gap:16px;align-items:stretch")}>
        <section className="card" style={sx("flex:999 1 560px;min-width:0")} aria-labelledby="fin-months">
          <CardHead
            id="fin-months"
            title="Koszty mediów 2026 wg miesięcy, tys. zł"
            right={
              <div className="row" style={sx("gap:14px;font-size:11.5px;color:#A1A1AA")} aria-hidden="true">
                <span className="row" style={{ gap: 6 }}>
                  <span style={sx("width:10px;height:10px;background:#B4B4BC;border-radius:2px")} />
                  Zmierzone
                </span>
                <span className="row" style={{ gap: 6 }}>
                  <span style={sx("width:10px;height:10px;border:1px dashed #9DB8F5;border-radius:2px")} />
                  Prognoza
                </span>
                <span className="row" style={{ gap: 6 }}>
                  <span style={sx("width:14px;border-top:2px solid #E8A33D")} />
                  Budżet
                </span>
              </div>
            }
          />
          <div role="img" aria-label={"Koszty mediów 2026 wg miesięcy: " + MONTH_BARS.map((b) => `${b.m} ${b.v}, budżet ${b.budV}`).join("; ")}>
            <div style={sx("padding:16px 14px 12px;display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:8px;height:240px")} aria-hidden="true">
              {MONTH_BARS.map((b) => (
                <div key={b.m} style={sx("display:flex;flex-direction:column;align-items:center;gap:6px;min-width:0")}>
                  <div style={sx("position:relative;flex:1;width:100%;display:flex;flex-direction:column;justify-content:flex-end")}>
                    <span style={{ ...sx("position:absolute;left:-2px;right:-2px;height:0;border-top:2px solid #E8A33D"), bottom: b.bud + "%" }} />
                    <div
                      style={{
                        ...sx(
                          "width:100%;border:1px dashed #7AA2F7;border-bottom:0;border-radius:3px 3px 0 0;background:repeating-linear-gradient(135deg,transparent 0 4px,rgba(122,162,247,.12) 4px 5px)",
                        ),
                        height: b.fh + "%",
                      }}
                    />
                    <div style={{ ...sx("width:100%;background:#B4B4BC;border-radius:2px 2px 0 0"), height: b.h + "%" }} title={b.v} />
                  </div>
                  <span className="mono" style={sx("font-size:10.5px;color:#8A8A93")}>
                    {b.m}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <p className="dim" style={sx("font-size:11.5px;padding:0 14px 12px")}>
            Grudzień: 291 tys. zł zmierzone do 10.12, reszta to prognoza. Skala: 0–1 000 tys. zł.
          </p>
        </section>

        <section className="card" style={sx("flex:1 1 300px")} aria-labelledby="fin-nov">
          <CardHead id="fin-nov" title="Listopad 2026, cała sieć" right={<Tag kind="measured" />} />
          <div style={sx("padding:4px 14px 10px")}>
            <Row l="Energia elektryczna" v={ZL(TOT.en)} />
            <Row l="Ciepło" v={ZL(TOT.heat)} />
            <Row l="Woda i ścieki" v={ZL(TOT.water)} />
            <div className="kvl">
              <span style={{ fontWeight: 600 }}>Koszty mediów razem</span>
              <span className="mono" style={{ fontWeight: 600 }}>
                {ZL(TOT.totM)}
              </span>
            </div>
            <Row l="Odchylenie od budżetu" v={"+" + TOT.budDev} vs="color:#F0B45C" />
            <Row l="Przychody obiektów" v={ZL(TOT.rev)} />
            <Row l="Wynik na mediach" v={ZL(TOT.rev - TOT.totM)} />
            <Row l="Koszt mediów na wizytę" v={TOT.perV} />
          </div>
        </section>
      </div>

      <section className="card" aria-labelledby="fin-byfac">
        <CardHead
          id="fin-byfac"
          title="Koszty i przychody wg obiektu, listopad 2026"
          right={
            <Link href={`${href.finance()}?tab=ledger`} scroll={false} className="lnk">
              Rejestr oszczędności
            </Link>
          }
        />
        <div className="scr" tabIndex={0} role="region" aria-label="Koszty i przychody wg obiektu">
          <table className="t" style={{ minWidth: 1180 }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: "14%" }}>Obiekt</th>
                <th scope="col" style={{ width: "9%", textAlign: "right" }}>Energia</th>
                <th scope="col" style={{ width: "9%", textAlign: "right" }}>Ciepło</th>
                <th scope="col" style={{ width: "8%", textAlign: "right" }}>Woda</th>
                <th scope="col" style={{ width: "14%" }}>Razem</th>
                <th scope="col" style={{ width: "9%", textAlign: "right" }}>Budżet</th>
                <th scope="col" style={{ width: "7%", textAlign: "right" }}>Odchyl.</th>
                <th scope="col" style={{ width: "9%", textAlign: "right" }}>Przychód</th>
                <th scope="col" style={{ width: "7%", textAlign: "right" }}>Na wizytę</th>
                <th scope="col" style={{ width: "7%", textAlign: "right" }}>Na godz.</th>
                <th scope="col" style={{ width: "7%", textAlign: "right" }}>Integracja</th>
              </tr>
            </thead>
            <tbody>
              {fins.map((f) => (
                <tr key={f.id}>
                  <RowTh>
                    <RowLink href={href.facility(f.id, "finance")}>{f.name}</RowLink>
                  </RowTh>
                  <td className="mono" style={{ textAlign: "right" }}>{f.en}</td>
                  <td className="mono" style={{ textAlign: "right" }}>{f.heat}</td>
                  <td className="mono" style={{ textAlign: "right" }}>{f.water}</td>
                  <td>
                    <div className="row" style={{ gap: 8 }}>
                      <span className="mono" style={sx("min-width:88px;text-align:right")}>
                        {f.tot}
                      </span>
                      <span style={sx("flex:1;height:4px;background:#1A1A1E;border-radius:2px;min-width:40px")} aria-hidden="true">
                        <span style={{ ...sx("display:block;height:4px;border-radius:2px;background:#B4B4BC"), width: f.barPct + "%" }} />
                      </span>
                    </div>
                  </td>
                  <td className="mono" style={sx("text-align:right;color:#A1A1AA")}>{f.bud}</td>
                  <td className="mono" style={sx("text-align:right", f.devS)}>{f.dev}</td>
                  <td className="mono" style={{ textAlign: "right" }}>{f.rev}</td>
                  <td className="mono" style={{ textAlign: "right" }}>{f.perV}</td>
                  <td className="mono" style={{ textAlign: "right" }}>{f.perH}</td>
                  <td className="mono" style={sx("text-align:right;color:#A1A1AA")}>{f.integ}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" style={sx("text-align:left;padding:8px 12px;border-top:1px solid #2A2A2F")}>
                  Razem
                </th>
                <td className="mono" style={{ textAlign: "right" }}>{ZL(TOT.en)}</td>
                <td className="mono" style={{ textAlign: "right" }}>{ZL(TOT.heat)}</td>
                <td className="mono" style={{ textAlign: "right" }}>{ZL(TOT.water)}</td>
                <td className="mono">{ZL(TOT.totM)}</td>
                <td className="mono" style={{ textAlign: "right" }}>{ZL(TOT.bud)}</td>
                <td className="mono" style={sx("text-align:right;color:#F0B45C")}>+{TOT.budDev}</td>
                <td className="mono" style={{ textAlign: "right" }}>{ZL(TOT.rev)}</td>
                <td className="mono" style={{ textAlign: "right" }}>{TOT.perV}</td>
                <td>
                  <br />
                </td>
                <td className="mono" style={{ textAlign: "right" }}>{ZL(TOT.integ)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}

function Row({ l, v, vs }: { l: string; v: string; vs?: string }) {
  return (
    <div className="kvl">
      <span className="mut">{l}</span>
      <span className="mono" style={vs ? sx(vs) : undefined}>
        {v}
      </span>
    </div>
  );
}

/** Porównanie obiektów: efektywność kosztowa (pasek przed kwotą, bez linków i stopki — jak w projekcie). */
export function FinCompare() {
  const { fname } = useControl();
  const fins = useMemo(() => finViews(fname), [fname]);
  return (
    <section className="card" aria-labelledby="fin-cmp">
      <CardHead id="fin-cmp" title="Porównanie obiektów: efektywność kosztowa, listopad 2026" />
      <div className="scr" tabIndex={0} role="region" aria-label="Porównanie obiektów">
        <table className="t" style={{ minWidth: 820 }}>
          <thead>
            <tr>
              <th scope="col" style={{ width: "20%" }}>Obiekt</th>
              <th scope="col" style={{ width: "30%" }}>Koszty mediów</th>
              <th scope="col" style={{ width: "14%", textAlign: "right" }}>Na wizytę</th>
              <th scope="col" style={{ width: "14%", textAlign: "right" }}>Na godzinę</th>
              <th scope="col" style={{ width: "12%", textAlign: "right" }}>Odchylenie</th>
              <th scope="col" style={{ width: "10%", textAlign: "right" }}>Przychód</th>
            </tr>
          </thead>
          <tbody>
            {fins.map((f) => (
              <tr key={f.id}>
                <RowTh>{f.name}</RowTh>
                <td>
                  <div className="row" style={{ gap: 8 }}>
                    <span style={sx("flex:1;height:8px;background:#1A1A1E;border-radius:2px")} aria-hidden="true">
                      <span style={{ ...sx("display:block;height:8px;border-radius:2px;background:#B4B4BC"), width: f.barPct + "%" }} />
                    </span>
                    <span className="mono" style={sx("min-width:90px;text-align:right")}>
                      {f.tot}
                    </span>
                  </div>
                </td>
                <td className="mono" style={{ textAlign: "right" }}>{f.perV}</td>
                <td className="mono" style={{ textAlign: "right" }}>{f.perH}</td>
                <td className="mono" style={sx("text-align:right", f.devS)}>{f.dev}</td>
                <td className="mono" style={{ textAlign: "right" }}>{f.rev}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
