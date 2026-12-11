"use client";

/**
 * Alerty (G4) — ekran 1:1 z projektu SPORTGRID CONTROL (template.html, is.alerts).
 * DEMO: 10 alertów z magazynu (przypisanie, potwierdzenie, zgłoszenie, rozwiązanie — symulacja w przeglądarce).
 * Pod nimi realne zdarzenia systemu z /api/v1/events (SystemEvents) — dane pilotażu, nie demo.
 */
import { useRef } from "react";
import { Btn, Chip, Lnk, PageHead, Screen, Seg, Sparkline, Toggle, href, sx, useControl } from "@/components/control-ui";
import { SEV } from "@/lib/demo/control/constants";
import { LN, plural } from "@/lib/demo/control/format";
import type { Alert, Sev } from "@/lib/demo/control/types";
import { SystemEvents } from "./SystemEvents";

/** Seria trendu telemetrii (w prototypie ta sama dla każdego alertu). */
const SPARK = [3, 4, 3, 5, 4, 6, 5, 7, 9, 12, 14, 13, 15, 16, 15, 17] as const;
const SPARK_D = LN(SPARK, 300, 48, 0, 20, 16);
const WHO = ["Marek Wójcik", "Tomasz Lis", "Paweł Nowak", "Ewa Mazur", "Anna Kowalczyk", "Krzysztof Zając", "K. Lewandowska"] as const;
const SEV_F = [
  ["all", "Wszystkie"],
  ["crit", "Krytyczne"],
  ["warn", "Ostrzeżenia"],
  ["info", "Informacje"],
] as const;
const ORD: Record<Sev, number> = { crit: 0, warn: 1, info: 2 };
const SEL_ROW = "background:#161619;box-shadow:inset 2px 0 0 #EDEDEF";
const resolved = (a: Alert) => a.st === "Rozwiązany";

export function AlertsScreen() {
  const ctl = useControl();
  const { state, fname } = ctl;
  const { alerts, aSev, aOpen } = state;
  const detailRef = useRef<HTMLElement>(null);
  // na wąskim ekranie szczegóły są pod listą — po wyborze alertu przewiń do nich (poprawka UX mobile)
  const pick = (id: string) => {
    ctl.setUi({ alertSel: id });
    const el = detailRef.current;
    if (el && el.getBoundingClientRect().top > window.innerHeight) requestAnimationFrame(() => el.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const list = alerts
    .filter((a) => (!aOpen || !resolved(a)) && (aSev === "all" || a.sev === aSev))
    .sort((a, b) => Number(resolved(a)) - Number(resolved(b)) || ORD[a.sev] - ORD[b.sev]);
  const sel = alerts.find((a) => a.id === state.alertSel) ?? list[0] ?? alerts[0];
  const open = alerts.filter((a) => !resolved(a));
  const cnt = (s: Sev) => open.filter((a) => a.sev === s).length;
  const [nCrit, nWarn, nInfo] = [cnt("crit"), cnt("warn"), cnt("info")];

  const setWho = (who: string) => {
    if (!sel) return;
    if (who) {
      ctl.assignAlert(sel.id, who);
      return;
    }
    // poprawka: „Nieprzypisany” nie pokazuje toastu „Przypisano: ”
    ctl.update((s) => ({ alerts: s.alerts.map((x) => (x.id === sel.id ? { ...x, who: "" } : x)) }));
    ctl.flash("Usunięto przypisanie");
  };
  // osoba spoza listy projektu (np. zalogowany operator) też musi być widoczna w polu wyboru
  const whoOpts = sel?.who && !(WHO as readonly string[]).includes(sel.who) ? [...WHO, sel.who] : WHO;

  return (
    <Screen>
      <PageHead
        title="Alerty"
        demo
        sub={
          <>
            {open.length} {plural(open.length, ["nierozwiązany", "nierozwiązane", "nierozwiązanych"])}: {nCrit} {plural(nCrit, ["krytyczny", "krytyczne", "krytycznych"])}, {nWarn}{" "}
            {plural(nWarn, ["ostrzeżenie", "ostrzeżenia", "ostrzeżeń"])}, {nInfo} {plural(nInfo, ["informacja", "informacje", "informacji"])}
          </>
        }
      />

      <div className="row" style={sx("gap:12px;flex-wrap:wrap")}>
        <Seg
          label="Waga alertu"
          value={aSev}
          onChange={(k) => ctl.setUi({ aSev: k })}
          items={SEV_F.map(([k, l]) => ({ k, l: l + " ", n: String(k === "all" ? open.length : cnt(k)) }))}
        />
        <div className="row" style={sx("gap:8px")}>
          <Toggle on={aOpen} onChange={(v) => ctl.setUi({ aOpen: v })} label="Tylko nierozwiązane" />
          <span style={sx("font-size:12.5px")} aria-hidden="true">
            Tylko nierozwiązane
          </span>
        </div>
      </div>

      <div style={sx("display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start")}>
        <div className="card" style={sx("flex:1 1 400px;min-width:0;overflow:hidden")}>
          {list.length ? (
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }} aria-label="Lista alertów">
              {list.map((a) => {
                const on = sel?.id === a.id;
                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      className="nv"
                      aria-current={on ? "true" : undefined}
                      style={sx("height:auto;padding:11px 14px;border-radius:0;align-items:flex-start;border-bottom:1px solid #1A1A1E;gap:10px", on ? SEL_ROW : "")}
                      onClick={() => pick(a.id)}
                    >
                      <span className="dot" aria-hidden="true" style={sx("margin-top:5px", "background:" + SEV[a.sev][1])} />
                      <span style={sx("display:flex;flex-direction:column;gap:2px;min-width:0;flex:1")}>
                        <span style={sx("font-size:12.5px;white-space:normal", resolved(a) ? "color:#85858E" : "color:#EDEDEF")}>
                          <span className="sgc-sr">{SEV[a.sev][0]}: </span>
                          {a.title}
                        </span>
                        <span style={sx("font-size:11.5px;color:#8A8A93")}>
                          {fname(a.fac)} · {a.cat}
                        </span>
                      </span>
                      <span style={sx("display:flex;flex-direction:column;align-items:flex-end;gap:2px")}>
                        <span className="mono dim" style={sx("font-size:11px")}>
                          {a.time}
                        </span>
                        <span style={sx("font-size:11px;color:#A1A1AA")}>{a.st}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div style={sx("padding:24px;text-align:center;color:#8A8A93")}>Brak alertów w tym widoku</div>
          )}
        </div>

        {sel && (
          <section ref={detailRef} className="card" style={sx("flex:999 1 520px;min-width:0")} aria-labelledby="sgc-al-title">
            <div style={sx("padding:16px;display:flex;flex-direction:column;gap:10px;border-bottom:1px solid #222226")}>
              <div className="row" style={sx("gap:8px;flex-wrap:wrap")} aria-live="polite">
                <Chip css={"color:" + SEV[sel.sev][1]}>
                  <span className="dot" aria-hidden="true" style={{ background: "currentColor" }} />
                  {SEV[sel.sev][0]}
                </Chip>
                <Chip>{sel.cat}</Chip>
                <Chip css={sel.st === "Rozwiązany" ? "color:#6FD3A6" : sel.st === "Nowy" ? "color:#F0B45C" : "color:#C9C9CF"}>{sel.st}</Chip>
              </div>
              <h2 id="sgc-al-title" style={sx("font-size:17px;font-weight:600;letter-spacing:-.01em;margin:0")}>
                {sel.title}
              </h2>
              <div className="row" style={sx("gap:14px;flex-wrap:wrap;font-size:12.5px")}>
                <Lnk onClick={() => ctl.go(href.facility(sel.fac))}>{fname(sel.fac)}</Lnk>
                <span className="mono dim">{sel.time}</span>
                {sel.dev && <Lnk onClick={() => ctl.go(href.device(sel.dev))}>Urządzenie {sel.dev}</Lnk>}
              </div>
            </div>

            <div style={sx("padding:14px 16px;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;border-bottom:1px solid #222226")}>
              <div style={sx("display:flex;flex-direction:column;gap:6px")}>
                <span className="lbl">Dane źródłowe</span>
                <p style={sx("font-size:12.5px;color:#C9C9CF")}>{sel.tel}</p>
                <Sparkline d={SPARK_D} W={300} H={48} ariaLabel="Trend telemetrii powiązanej z alertem" />
              </div>
              <div style={sx("display:flex;flex-direction:column;gap:10px")}>
                <div style={sx("display:flex;flex-direction:column;gap:3px")}>
                  <div className="kh" style={sx("justify-content:flex-start")}>
                    <span className="lbl">Szacowany wpływ finansowy</span>
                    <span className="tag te">Szac.</span>
                  </div>
                  <span style={sx("font-size:13px;font-weight:500")}>{sel.impact}</span>
                </div>
                <div style={sx("display:flex;flex-direction:column;gap:3px")}>
                  <span className="lbl">Rekomendowane działanie</span>
                  <span style={sx("font-size:12.5px;color:#C9C9CF")}>{sel.rec}</span>
                </div>
              </div>
            </div>

            <div style={sx("padding:14px 16px;display:flex;flex-direction:column;gap:12px")}>
              {sel.resN && (
                <div role="status" style={sx("border:1px solid rgba(70,194,142,.3);border-radius:6px;padding:9px 10px;font-size:12.5px;color:#6FD3A6")}>
                  {sel.resN}
                </div>
              )}
              <div className="row" style={sx("gap:10px;flex-wrap:wrap")}>
                <label htmlFor="aw" className="fl">
                  Przypisany pracownik
                </label>
                <select id="aw" className="in" style={sx("width:220px;max-width:100%")} value={sel.who} onChange={(e) => setWho(e.target.value)}>
                  <option value="">Nieprzypisany</option>
                  {whoOpts.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
                {sel.ticket && <Lnk onClick={() => ctl.go(href.incidents())}>Zgłoszenie {sel.ticket}</Lnk>}
              </div>
              {!resolved(sel) && (
                <div className="row" style={sx("gap:8px;flex-wrap:wrap")}>
                  {sel.st === "Nowy" && <Btn onClick={() => ctl.ackAlert(sel.id)}>Potwierdź</Btn>}
                  {sel.dev && <Btn onClick={() => ctl.go(href.device(sel.dev))}>Przejdź do urządzenia</Btn>}
                  {!sel.ticket && <Btn onClick={() => ctl.alertToTicket(sel.id)}>Utwórz zgłoszenie serwisowe</Btn>}
                  <Btn variant="primary" onClick={() => ctl.resolveAlert(sel.id)}>
                    Oznacz jako rozwiązany
                  </Btn>
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      <SystemEvents />
    </Screen>
  );
}
