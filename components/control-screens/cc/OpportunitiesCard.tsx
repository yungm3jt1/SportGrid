"use client";

/**
 * DEMO: „Szanse finansowe” (Main.dc.html 701-720) i „Wymagają uwagi” (722-731) z Centrum dowodzenia.
 * Kolejność szans = ccOpps (o1 przypięta, potem malejąco po korzyści miesięcznej), alerty = 5 pierwszych otwartych.
 */
import { Bar, Btn, Chip, Dot, Lnk, Tag, sx, useControl } from "@/components/control-ui";
import { href } from "@/components/control-ui/routes";
import { sevColor, sevLabel } from "@/lib/demo/control/format";
import { ccOpps, oppView } from "@/lib/demo/control/state";

export function OpportunitiesCard() {
  const ctl = useControl();
  const { state, fname } = ctl;
  const list = ccOpps(state.opps).map((o) => oppView(o, fname));

  return (
    <section className="card" style={sx("border-color:#2E2E33")} aria-labelledby="cc-opps-h">
      <div className="ch">
        <div style={sx("display:flex;flex-direction:column")}>
          <h2 className="ct" id="cc-opps-h" style={{ margin: 0 }}>
            Szanse finansowe
          </h2>
          <span className="dim" style={sx("font-size:11.5px")}>
            Wykryte automatycznie z telemetrii, faktur i rezerwacji
          </span>
        </div>
        <Lnk onClick={() => ctl.go(href.optimization())} aria-label="Wszystkie szanse finansowe">
          Wszystkie
        </Lnk>
      </div>
      {list.map((o) => (
        <article key={o.id} aria-label={`${o.title} · ${o.facName}`} style={sx("padding:12px 14px;border-bottom:1px solid #1C1C20;display:flex;flex-direction:column;gap:8px")}>
          <div className="row" style={sx("justify-content:space-between;align-items:flex-start;gap:10px")}>
            <div style={sx("display:flex;flex-direction:column;gap:2px;min-width:0")}>
              <h3 style={sx("font-weight:600;font-size:13px;margin:0")}>
                {o.title} · {o.facName}
              </h3>
              <span className="mut" style={sx("font-size:12px")}>
                {o.short}
              </span>
            </div>
            <Chip css={o.stS} style={{ flex: "none" }}>
              <span aria-live="polite">{o.st}</span>
            </Chip>
          </div>
          <div className="row" style={sx("gap:18px;flex-wrap:wrap")}>
            <div style={sx("display:flex;flex-direction:column;gap:1px")}>
              <span className="ks">{o.kindL}</span>
              <span className="row" style={sx("gap:6px")}>
                <span className="mono" style={sx("font-weight:600")}>
                  {o.benTxt}
                </span>
                <Tag kind="estimated" />
              </span>
            </div>
            <div style={sx("display:flex;flex-direction:column;gap:3px;min-width:90px")}>
              <span className="ks">Pewność {o.confTxt}</span>
              <Bar pct={o.conf} width={90} />
            </div>
            <div style={sx("display:flex;flex-direction:column;gap:1px")}>
              <span className="ks">Wdrożenie</span>
              <span style={sx("font-size:12px")}>{o.impl}</span>
            </div>
          </div>
          <p style={sx("font-size:12px;color:#C9C9CF")}>{o.action}</p>
          {!o.isDone && (
            <div className="row" style={sx("flex-wrap:wrap")}>
              <Btn variant="primary" size="sm" disabledReason={o.st === "Zatwierdzona" && o.id !== "o1" ? "Działanie jest już zatwierdzone" : undefined} onClick={() => ctl.approveOpp(o.id)}>
                Zatwierdź działanie
              </Btn>
              {o.hasDev && (
                <Btn size="sm" onClick={() => ctl.go(href.device(o.dev))}>
                  Sprawdź urządzenie
                </Btn>
              )}
              <Btn variant="ghost" size="sm" onClick={() => ctl.go(href.optimization(), { oppSel: o.id })}>
                Szczegóły
              </Btn>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}

export function AttentionCard() {
  const ctl = useControl();
  const { sortedOpenAlerts, fname } = ctl;
  const list = sortedOpenAlerts.slice(0, 5);
  return (
    <section className="card" aria-labelledby="cc-att-h">
      <div className="ch">
        <h2 className="ct" id="cc-att-h" style={{ margin: 0 }}>
          Wymagają uwagi
        </h2>
        <Lnk onClick={() => ctl.go(href.alerts(), { aOpen: true, aSev: "all" })}>Skrzynka alertów</Lnk>
      </div>
      {list.map((a) => (
        <button
          key={a.id}
          type="button"
          className="nv"
          style={sx("height:auto;padding:9px 14px;border-radius:0;align-items:flex-start;color:#EDEDEF;border-bottom:1px solid #1A1A1E")}
          onClick={() => ctl.go(href.alerts(), { alertSel: a.id, aOpen: true })}
        >
          <Dot style={{ marginTop: 5, background: sevColor(a.sev) }} />
          <span style={sx("display:flex;flex-direction:column;gap:1px;min-width:0;flex:1")}>
            <span style={sx("font-size:12.5px;white-space:normal")}>{a.title}</span>
            <span style={sx("font-size:11.5px;color:#8A8A93")}>
              {sevLabel(a.sev)} · {fname(a.fac)}
            </span>
          </span>
          <span className="mono dim" style={sx("font-size:11px")}>
            {a.time}
          </span>
        </button>
      ))}
      {list.length === 0 && <div style={sx("padding:14px;color:#8A8A93;font-size:12px")}>Brak nierozwiązanych alertów</div>}
    </section>
  );
}
