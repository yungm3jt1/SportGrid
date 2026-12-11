"use client";

/**
 * Nowa automatyzacja (G4) — kreator reguły GDY / JEŻELI / TO 1:1 z projektu (template.html, is.builder).
 * DEMO: szacunek, test na „danych historycznych” i zapis działają w magazynie przeglądarki (useControl).
 * Prawdziwe reguły ESP32 tworzy się w panelu urządzenia (wyjście LIGHT) — link w nagłówku karty urządzeń.
 */
import { useEffect, type CSSProperties, type ReactNode } from "react";
import { Btn, Card, Input, PageHead, Screen, Select, SrOnly, Toggle, href, sx, useControl } from "@/components/control-ui";
import { ACTS, WHENS } from "@/lib/demo/control/constants";
import { N, PL, ZL, plural } from "@/lib/demo/control/format";
import { canSaveDraft, draftSentence, estimateDraft } from "@/lib/demo/control/state";

const DAYS = ["Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"] as const;
const DAYS_FULL = ["poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"] as const;
const ZDARZENIE = ["zdarzenie", "zdarzenia", "zdarzeń"] as const;

/** Karta z lewą szyną etykiety (GDY / JEŻELI / TO). */
function RailCard({ rail, children, bodyStyle, labelledBy }: { rail: string; children: ReactNode; bodyStyle: CSSProperties; labelledBy?: string }) {
  return (
    <div className="card" style={sx("display:flex;gap:0")} role="group" aria-labelledby={labelledBy}>
      <div style={sx("width:72px;flex:none;border-right:1px solid #222226;display:flex;align-items:flex-start;justify-content:center;padding-top:14px")}>
        <span className="mono" id={labelledBy} style={sx("font-weight:600;font-size:12px")}>
          {rail}
        </span>
      </div>
      <div style={bodyStyle}>{children}</div>
    </div>
  );
}

export function BuilderScreen() {
  const ctl = useControl();
  const { state, devs, facilities, ensureDraft } = ctl;
  const dr = state.draft;

  // wejście bezpośrednio na /operator/automations/new (bez szablonu) → domyślny szkic „light” (jak przycisk „Nowa automatyzacja”)
  useEffect(() => {
    ensureDraft();
  }, [ensureDraft]);

  if (!dr) return null;

  const est = estimateDraft(dr);
  const canSave = canSaveDraft(dr);
  const why = !dr.name.trim() ? "Podaj nazwę reguły" : "Wybierz urządzenie, którym reguła ma sterować";
  const bdDev = devs.filter((x) => x.fac === dr.fac);
  const set = ctl.setDraft;

  const save = () => {
    if (canSave) ctl.saveAuto();
  };
  const cancel = () => {
    ctl.go(href.automations());
    ctl.update(() => ({ draft: null, test: "" }));
  };
  const addCond = () => {
    const t = dr.newCond.trim();
    if (!t) return;
    const id = dr.conds.reduce((m, c) => Math.max(m, c.id), 0) + 1;
    set({ conds: [...dr.conds, { id, t, on: true }], newCond: "" });
  };

  const saveBtn = (label: string, style?: CSSProperties) => (
    <Btn variant="primary" style={style} disabledReason={canSave ? undefined : why} onClick={save}>
      {label}
    </Btn>
  );

  return (
    <Screen>
      <PageHead
        title="Nowa automatyzacja"
        demo
        sub="Reguła GDY / JEŻELI / TO dla wybranego obiektu i urządzenia"
        actions={
          <>
            <Btn variant="ghost" onClick={cancel}>
              Anuluj
            </Btn>
            {saveBtn("Zapisz i aktywuj")}
          </>
        }
      />
      <div style={sx("display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start")}>
        {/* LEWA kolumna: obiekt, urządzenie, GDY/JEŻELI/TO, harmonogram */}
        <div style={sx("flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:12px")}>
          <Card style={sx("padding:14px;display:flex;flex-direction:column;gap:12px")}>
            <div className="g2">
              <div className="fld">
                <label className="fl" htmlFor="bn">
                  Nazwa reguły
                </label>
                <Input id="bn" value={dr.name} onChange={(e) => set({ name: e.target.value })} aria-invalid={!dr.name.trim() || undefined} />
              </div>
              <div className="fld">
                <label className="fl" htmlFor="bf">
                  Obiekt
                </label>
                <Select id="bf" value={dr.fac} onChange={(e) => set({ fac: e.target.value, dev: "" })}>
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="fld" role="group" aria-labelledby="sgc-bd-dev">
              <span className="fl" id="sgc-bd-dev">
                Urządzenie
              </span>
              <div style={sx("display:flex;flex-wrap:wrap;gap:6px")}>
                {bdDev.map((x) => {
                  const ok = (x.ctl === "control" || x.ctl === "approval") && x.online;
                  const whyDis = x.ctl === "locked" ? "krytyczne" : !x.online ? "offline" : x.ctl === "read" ? "tylko odczyt" : x.ctl === "approval" ? "z zatwierdzeniem" : "";
                  const picked = dr.dev === x.id;
                  return (
                    <button
                      key={x.id}
                      type="button"
                      className="opt"
                      aria-pressed={picked}
                      aria-disabled={!ok || undefined}
                      title={ok ? undefined : "Niedostępne do sterowania automatycznego: " + whyDis}
                      style={sx(
                        "flex-direction:column;align-items:flex-start;gap:0",
                        picked ? "border-color:#EDEDEF;background:#1A1A1E;color:#EDEDEF" : ok ? "" : "opacity:.45;cursor:not-allowed",
                      )}
                      onClick={() => {
                        if (ok) set({ dev: x.id });
                      }}
                    >
                      <span className="mono" style={sx("font-size:11.5px")}>
                        {x.id}
                      </span>
                      <span style={sx("font-size:11.5px;font-weight:400")}>{x.name}</span>
                      {!ok && <span style={sx("font-size:10.5px;color:#F58A8A")}>{whyDis}</span>}
                    </button>
                  );
                })}
              </div>
              {bdDev.length === 0 && (
                <span className="dim" style={sx("font-size:12px")}>
                  Brak urządzeń w obiekcie
                </span>
              )}
            </div>
          </Card>

          <RailCard rail="GDY" labelledBy="sgc-bd-gdy" bodyStyle={sx("padding:12px 14px;flex:1;display:flex;flex-direction:column;gap:6px;min-width:0")}>
            <label className="fl" htmlFor="bw">
              Zdarzenie wyzwalające
            </label>
            <Select id="bw" value={dr.when} onChange={(e) => set({ when: e.target.value })}>
              {Object.entries(WHENS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </RailCard>

          <RailCard rail="JEŻELI" labelledBy="sgc-bd-jezeli" bodyStyle={sx("padding:8px 14px 12px;flex:1;display:flex;flex-direction:column;gap:2px;min-width:0")}>
            {dr.conds.map((c) => (
              <div key={c.id} className="row" style={sx("padding:7px 0;border-bottom:1px solid #1A1A1E;gap:10px")}>
                <Toggle
                  on={c.on}
                  onChange={() => set({ conds: dr.conds.map((x) => (x.id === c.id ? { ...x, on: !x.on } : x)) })}
                  label={"Włącz warunek: " + c.t}
                />
                <span style={sx("flex:1;font-size:12.5px;min-width:0", c.on ? "color:#EDEDEF" : "color:#85858E;text-decoration:line-through")}>{c.t}</span>
                <Btn variant="ghost" size="sm" aria-label={"Usuń warunek: " + c.t} onClick={() => set({ conds: dr.conds.filter((x) => x.id !== c.id) })}>
                  Usuń
                </Btn>
              </div>
            ))}
            <form
              className="row"
              style={sx("padding-top:8px")}
              onSubmit={(e) => {
                e.preventDefault();
                addCond();
              }}
            >
              <SrOnly as="label" htmlFor="bc">
                Nowy warunek
              </SrOnly>
              <Input id="bc" placeholder="Dodaj warunek, np. Temperatura hali powyżej 16 °C" value={dr.newCond} onChange={(e) => set({ newCond: e.target.value })} />
              <Btn type="submit">Dodaj</Btn>
            </form>
          </RailCard>

          <RailCard rail="TO" labelledBy="sgc-bd-to" bodyStyle={sx("padding:12px 14px;flex:1;display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;min-width:0")}>
            <div className="fld">
              <label className="fl" htmlFor="ba">
                Działanie
              </label>
              <Select id="ba" value={dr.act} onChange={(e) => set({ act: e.target.value })}>
                {Object.entries(ACTS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </Select>
            </div>
            <div className="fld">
              <label className="fl" htmlFor="bdl">
                Opóźnienie, min
              </label>
              <Input id="bdl" className="mono" inputMode="numeric" value={dr.delay} onChange={(e) => set({ delay: e.target.value })} />
            </div>
          </RailCard>

          <Card style={sx("padding:12px 14px;display:flex;flex-wrap:wrap;gap:18px;align-items:flex-end")}>
            <div className="fld" role="group" aria-labelledby="sgc-bd-days">
              <span className="fl" id="sgc-bd-days">
                Dni obowiązywania
              </span>
              <div className="row" style={sx("gap:4px")}>
                {DAYS.map((l, i) => (
                  <Btn
                    key={l}
                    size="sm"
                    aria-pressed={dr.days[i]}
                    aria-label={DAYS_FULL[i]}
                    style={sx("width:32px;padding:0", dr.days[i] ? "background:#EDEDEF;color:#0A0A0B;border-color:#EDEDEF" : "")}
                    onClick={() => {
                      const d = dr.days.slice();
                      d[i] = !d[i];
                      set({ days: d });
                    }}
                  >
                    {l}
                  </Btn>
                ))}
              </div>
            </div>
            <div className="fld" role="group" aria-labelledby="sgc-bd-win">
              <span className="fl" id="sgc-bd-win">
                Okno czasowe
              </span>
              <div className="row">
                <SrOnly as="label" htmlFor="bfr">
                  Od
                </SrOnly>
                <Input id="bfr" className="mono" style={sx("width:110px")} type="time" value={dr.from} onChange={(e) => set({ from: e.target.value })} />
                <span className="dim">do</span>
                <SrOnly as="label" htmlFor="bto">
                  Do
                </SrOnly>
                <Input id="bto" className="mono" style={sx("width:110px")} type="time" value={dr.to} onChange={(e) => set({ to: e.target.value })} />
              </div>
            </div>
            <div className="row" style={sx("gap:10px")}>
              <Toggle on={dr.appr} onChange={() => set({ appr: !dr.appr })} label="Wymagaj zatwierdzenia administratora" />
              <span style={sx("font-size:12.5px")} aria-hidden="true">
                Wymagaj zatwierdzenia administratora
              </span>
            </div>
            <div className="row" style={sx("gap:10px")}>
              <Toggle on={dr.notify} onChange={() => set({ notify: !dr.notify })} label="Powiadamiaj kierownika obiektu" />
              <span style={sx("font-size:12.5px")} aria-hidden="true">
                Powiadamiaj kierownika obiektu
              </span>
            </div>
          </Card>
        </div>

        {/* PRAWA kolumna: podgląd, szacunek, test, zapis */}
        <div style={sx("flex:1 1 340px;min-width:0;display:flex;flex-direction:column;gap:12px")}>
          <Card style={sx("padding:14px;display:flex;flex-direction:column;gap:8px")}>
            <span className="lbl">Podgląd reguły</span>
            <p style={sx("font-size:13px;line-height:1.55")} aria-live="polite">
              {draftSentence(dr)}
            </p>
          </Card>

          <section className="card" aria-labelledby="sgc-bd-est">
            <div className="ch">
              <h2 className="ct" id="sgc-bd-est" style={{ margin: 0 }}>
                Szacowany wpływ finansowy
              </h2>
              <span className="tag tp">Prognoza</span>
            </div>
            {est ? (
              <>
                <div style={sx("padding:4px 14px 8px")}>
                  <div className="kvl">
                    <span className="mut">Oszczędność miesięczna</span>
                    <span className="mono" style={sx("font-weight:600")}>
                      {ZL(Math.round(est.zl))}/mies.
                    </span>
                  </div>
                  <div className="kvl">
                    <span className="mut">W kwartale</span>
                    <span className="mono">{ZL(Math.round(est.zl * 3))}</span>
                  </div>
                  <div className="kvl">
                    <span className="mut">Energia</span>
                    <span className="mono">{N(est.kwh, 0)} kWh/mies.</span>
                  </div>
                  <div className="kvl">
                    <span className="mut">Krótsza praca urządzenia</span>
                    <span className="mono">{N(est.h, 1)} h/mies.</span>
                  </div>
                </div>
                <p className="dim" style={sx("font-size:11.5px;padding:0 14px 12px")}>
                  Na podstawie 30 dni historii ({est.events} {plural(est.events, ZDARZENIE)}), z uwzględnieniem opóźnienia i dni obowiązywania. Do oszczędności zmierzonych trafi dopiero po weryfikacji licznikiem.
                </p>
              </>
            ) : (
              <div style={sx("padding:14px;color:#8A8A93;font-size:12.5px")}>
                Wpływ pośredni lub brak pomiaru mocy urządzenia. Wybierz urządzenie z pomiarem, aby oszacować oszczędność.
              </div>
            )}
          </section>

          <Card style={sx("padding:14px;display:flex;flex-direction:column;gap:10px")}>
            <div className="row" style={sx("justify-content:space-between;flex-wrap:wrap")}>
              <span className="ct">Test reguły</span>
              <Btn onClick={ctl.runTest} disabled={state.test === "running"}>
                Testuj na danych historycznych
              </Btn>
            </div>
            <div aria-live="polite" style={sx("display:flex;flex-direction:column")}>
              {state.test === "" && (
                <span className="dim" style={sx("font-size:12px")}>
                  Test nie wysyła poleceń do urządzeń.
                </span>
              )}
              {state.test === "running" && <span style={sx("font-size:12.5px;color:#F0B45C")}>Odtwarzanie 30 dni telemetrii i rezerwacji…</span>}
              {state.test === "done" && (
                <div style={sx("border:1px solid rgba(70,194,142,.3);border-radius:6px;padding:10px;font-size:12.5px;color:#C9C9CF")}>
                  {est
                    ? "Na danych z 30 dni reguła uruchomiłaby się " +
                      est.events +
                      " " +
                      plural(est.events, PL.raz) +
                      " i skróciłaby pracę urządzenia łącznie o " +
                      N(est.h, 1) +
                      " h. Brak konfliktów z rezerwacjami i harmonogramem obiektu."
                    : "Na danych z 30 dni reguła uruchomiłaby się 3 razy. Wpływ kosztowy pośredni (alerty, zgłoszenia)."}
                </div>
              )}
            </div>
          </Card>

          {saveBtn("Zapisz i aktywuj regułę", sx("height:36px"))}
        </div>
      </div>
    </Screen>
  );
}
