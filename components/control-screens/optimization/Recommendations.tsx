"use client";

// DEMO: silnik rekomendacji z projektu SPORTGRID CONTROL (Optymalizacja, template.html 1625–1673, logika 2541–2553).
// Dane i statusy z magazynu demo (lib/demo/control) — zatwierdzenie/odrzucenie zmienia KPI, plakietkę nawigacji i cc.
import { useMemo } from "react";
import { Btn, Chip, Kpi, KpiStrip, Seg, sx, useControl } from "@/components/control-ui";
import { N, plural, ZL } from "@/lib/demo/control/format";
import { OPP_DONE, oppView } from "@/lib/demo/control/state";
import type { Opp } from "@/lib/demo/control/types";

type SortKey = "impact" | "effort" | "conf";

const SORTS: readonly { k: SortKey; l: string }[] = [
  { k: "impact", l: "Wpływ finansowy" },
  { k: "effort", l: "Nakład wdrożenia" },
  { k: "conf", l: "Pewność" },
];

/** Sortowanie z prototypu: wpływ = korzyść roczna malejąco; nakład = effN rosnąco, potem korzyść; pewność malejąco. */
function sortOpps(list: readonly Opp[], k: SortKey): Opp[] {
  return list.slice().sort((a, b) => {
    if (k === "impact") return (b.kind === "once" ? b.benN : b.benN * 12) - (a.kind === "once" ? a.benN : a.benN * 12);
    if (k === "effort") return a.effN - b.effN || b.benN - a.benN;
    return b.conf - a.conf;
  });
}

const SEL = "background:#161619;box-shadow:inset 2px 0 0 #EDEDEF";

const QA: readonly [string, string, keyof Opp][] = [
  ["1", "Na czym polega problem?", "problem"],
  ["2", "Jakie dane to potwierdzają?", "data"],
  ["3", "Ile to teraz kosztuje?", "cost"],
  ["4", "Jakie działanie rekomendujemy?", "action"],
  ["5", "Ile kosztuje wdrożenie?", "impl"],
  ["6", "Jaka jest szacowana korzyść?", "ben"],
  ["7", "Jaki jest szacowany okres zwrotu?", "pay"],
];

/** Sekcja „Rekomendacje” ekranu Optymalizacja — 1:1 z projektu. */
export function Recommendations() {
  const ctl = useControl();
  const { state, sums, fname } = ctl;
  const opps = state.opps;

  const rows = useMemo(() => sortOpps(opps, state.oppSort).map((o) => oppView(o, fname)), [opps, state.oppSort, fname]);
  const selRaw = opps.find((o) => o.id === state.oppSel) ?? opps[0];
  const sel = selRaw ? oppView(selRaw, fname) : null;

  const open = opps.filter((o) => !OPP_DONE.includes(o.st));
  const sumOnce = open.filter((o) => o.kind === "once").reduce((a, o) => a + o.benN, 0);
  const sumImpl = open.reduce((a, o) => a + o.implN, 0);
  const done = opps.filter((o) => o.st === "Wdrożona").length;

  // Akcje jak w prototypie (op.approve/implement/investigate/reject); o1 → panel OSW-HG-01 z toastem.
  const approve = (o: Opp) => (o.id === "o1" ? ctl.approveOpp(o.id) : ctl.setOppStatus(o.id, "Zatwierdzona", "Rekomendacja zatwierdzona"));

  return (
    <>
      <KpiStrip min={160} label="Podsumowanie rekomendacji">
        <Kpi first label="Oszczędności możliwe" tag="forecast" value={ZL(sums.futSave) + "/mies."} sub="otwarte rekomendacje" />
        <Kpi label="Przychód możliwy" tag="forecast" value={ZL(sums.futRev) + "/mies."} sub="niewykorzystane godziny" />
        <Kpi label="Jednorazowo" tag="forecast" value={ZL(sumOnce)} sub="np. serwis gwarancyjny" />
        <Kpi label="Koszt wdrożeń" value={ZL(sumImpl)} sub="łącznie dla otwartych" />
        {/* poprawka liczebnika: „1 otwarta”, „3 otwarte”, „8 otwartych” */}
        <Kpi label="Wdrożone" value={String(done)} sub={`${N(open.length)} ${plural(open.length, ["otwarta", "otwarte", "otwartych"])}`} />
      </KpiStrip>

      <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
        <span className="fl" aria-hidden="true">
          Priorytet wg
        </span>
        <Seg items={SORTS} value={state.oppSort} onChange={(k) => ctl.setUi({ oppSort: k })} label="Priorytet wg" />
      </div>

      <div style={sx("display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start")}>
        <div className="card scr" style={sx("flex:999 1 780px;min-width:0")} tabIndex={0} role="region" aria-label="Lista rekomendacji">
          <table className="t" style={{ minWidth: 780 }}>
            <caption className="sgc-sr">Rekomendacje, posortowane wg: {SORTS.find((s) => s.k === state.oppSort)?.l}</caption>
            <thead>
              <tr>
                <th scope="col" style={{ width: "30%" }}>Rekomendacja</th>
                <th scope="col" style={{ width: "16%", textAlign: "right" }}>Korzyść</th>
                <th scope="col" style={{ width: "16%", textAlign: "right" }}>Rocznie</th>
                <th scope="col" style={{ width: "10%" }}>Nakład</th>
                <th scope="col" style={{ width: "12%" }}>Pewność</th>
                <th scope="col" style={{ width: "16%" }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => {
                const on = sel?.id === o.id;
                const s = on ? SEL : "";
                return (
                  <tr key={o.id}>
                    <th scope="row" style={sx("text-align:left;font-weight:500;padding:9px 12px;border-bottom:1px solid #1A1A1E", s)}>
                      <div style={sx("display:flex;flex-direction:column;gap:1px")}>
                        <button type="button" className="rl" aria-pressed={on} onClick={() => ctl.setUi({ oppSel: o.id })} style={{ textAlign: "left" }}>
                          {o.title}
                        </button>
                        <span style={sx("font-size:11.5px;color:#8A8A93;font-weight:400")}>
                          {o.facName} · {o.cat}
                        </span>
                      </div>
                    </th>
                    <td className="mono" style={sx("text-align:right", s)}>
                      {o.benTxt}
                    </td>
                    <td className="mono" style={sx("text-align:right;color:#A1A1AA", s)}>
                      {o.annualTxt}
                    </td>
                    <td style={sx(s)}>{o.eff}</td>
                    <td style={sx(s)}>
                      <div className="row" style={{ gap: 6 }}>
                        <span className="mono" style={sx("font-size:12px;min-width:32px")}>
                          {o.confTxt}
                        </span>
                        <span style={sx("width:44px;height:3px;background:#232327;border-radius:2px")} aria-hidden="true">
                          <span style={{ ...sx("display:block;height:3px;border-radius:2px;background:#B4B4BC"), width: o.conf + "%" }} />
                        </span>
                      </div>
                    </td>
                    <td style={sx(s)}>
                      <Chip css={o.stS}>{o.st}</Chip>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {sel && (
          <section className="card" style={sx("flex:1 1 380px;min-width:0")} aria-labelledby="opp-sel-title">
            <div className="ch">
              <div style={sx("display:flex;flex-direction:column")}>
                <h2 className="ct" id="opp-sel-title" style={{ margin: 0 }}>
                  {sel.title} · {sel.facName}
                </h2>
                <span className="dim" style={{ fontSize: 11.5 }}>
                  {sel.kindL} · pewność {sel.confTxt} · nakład {sel.eff}
                </span>
              </div>
              <span aria-live="polite">
                <Chip css={sel.stS}>{sel.st}</Chip>
              </span>
            </div>
            <div>
              {QA.map(([n, q, k]) => (
                <div key={n} style={sx("padding:9px 14px;border-bottom:1px solid #1A1A1E;display:grid;grid-template-columns:20px 1fr;gap:2px 8px")}>
                  <span className="mono dim" style={sx("font-size:11px;padding-top:1px")} aria-hidden="true">
                    {n}
                  </span>
                  <span style={sx("font-size:11.5px;color:#8A8A93")}>{q}</span>
                  <span />
                  <span style={{ fontSize: 12.5 }}>{String(sel[k])}</span>
                </div>
              ))}
            </div>
            {!sel.isDone && (
              <div style={sx("padding:12px 14px;display:flex;flex-wrap:wrap;gap:8px")}>
                <Btn variant="primary" onClick={() => approve(selRaw!)}>
                  Zatwierdź
                </Btn>
                <Btn onClick={() => ctl.implementOpp(sel.id)}>Wdróż</Btn>
                <Btn onClick={() => ctl.setOppStatus(sel.id, "Do analizy", "Przekazano do analizy")}>Do analizy</Btn>
                <Btn variant="danger" onClick={() => ctl.setOppStatus(sel.id, "Odrzucona", "Rekomendacja odrzucona")}>
                  Odrzuć
                </Btn>
              </div>
            )}
          </section>
        )}
      </div>
    </>
  );
}
