"use client";

/**
 * Szczegóły urządzenia demonstracyjnego (G3) — 1:1 z projektu (Main.dc.html, is.device).
 * DEMO: sterowanie to symulacja w przeglądarce (requested → +0,7 s pending → +1,9 s ack → +3,8 s confirmed;
 * OSW-AR-EXT → +5,4 s failed). Stan „potwierdzony” pojawia się dopiero po fazie confirmed — nigdy wcześniej.
 */
import Link from "next/link";
import { Btn, Card, CardHead, DemoTag, Dot, LnkLink, Opt, SrOnly, href, sx, useControl, useNow, TableScroll, RowTh, Input } from "@/components/control-ui";
import { AR, LN, N, NBSP, warsawClock } from "@/lib/demo/control/format";
import { IN_FLIGHT } from "@/lib/demo/control/state";
import type { DeviceEff } from "@/lib/demo/control/types";
import { FailBox, NoControl, PhaseBox, StateBox, Stepper, TwoCol, type StepView } from "./parts";

const CTL_L: Record<DeviceEff["ctl"], string> = {
  control: "Sterowanie zatwierdzone (urządzenie niekrytyczne)",
  approval: "Sterowanie wymaga zatwierdzenia kierownika",
  read: "Tylko odczyt",
  locked: "Urządzenie krytyczne: zdalne sterowanie zablokowane",
};
const CTL_S: Record<DeviceEff["ctl"], string> = {
  locked: "color:#F58A8A;border-color:rgba(240,99,99,.35)",
  read: "color:#A1A1AA",
  approval: "color:#F0B45C;border-color:rgba(232,163,61,.35)",
  control: "color:#6FD3A6;border-color:rgba(70,194,142,.35)",
};
const PHASE_TXT: Record<string, string> = {
  requested: "Żądanie utworzone",
  pending: "Wysłano, oczekuje na potwierdzenie",
  ack: "Sterownik potwierdził odbiór, oczekiwanie na pomiar",
  confirmed: "Wykonano i potwierdzono pomiarem",
  failed: "Błąd komunikacji: brak potwierdzenia",
  approval: "Oczekuje na zatwierdzenie kierownika",
};
const STEP_DEF: [string, string, string][] = [
  ["requested", "Żądanie utworzone", "Żądany stan zapisany w systemie"],
  ["pending", "Polecenie wysłane", "Oczekuje na odpowiedź sterownika"],
  ["ack", "Potwierdzenie sterownika", "Sterownik przyjął polecenie"],
  ["confirmed", "Stan potwierdzony pomiarem", "Rzeczywisty stan urządzenia zmieniony"],
];
const ORDER = ["requested", "pending", "ack", "confirmed"];

const stLabel = (st: string) => (st === "on" ? "WŁĄCZONE" : st === "off" ? "WYŁĄCZONE" : st === "fault" ? "AWARIA" : st === "meas" ? "POMIAR" : "NIEZNANY");
const onlDot = (on: boolean) => (on ? "background:#46C28E" : "background:transparent;border:1.5px dashed #B4B4BC");
const logColor = (r: string) => (r.startsWith("Potwierdzono") || r.startsWith("Zatwierdzone") ? "color:#6FD3A6" : r.startsWith("Brak") || r.startsWith("Odrzucone") ? "color:#F58A8A" : "color:#A1A1AA");

export function DemoDeviceDetail({ d }: { d: DeviceEff }) {
  const ctl = useControl();
  const { state } = ctl;
  const now = useNow(1000);
  const c = d.cmd;
  const ph = c.phase || "";
  const inFlight = IN_FLIGHT.includes(ph);
  const canCtl = (d.ctl === "control" || d.ctl === "approval") && d.online && !inFlight;
  const isOff = d.st === "off";
  const fac = ctl.fname(d.fac);

  // wykres: 25 punktów, spadek na końcu po potwierdzonej zmianie mocy
  const pts: number[] = [];
  for (let k = 0; k <= 24; k++) pts.push(d.base.kw == null ? 0 : d.base.kw * (1 + 0.018 * Math.sin(k * 1.7)));
  if (d.base.kw != null && d.kw !== d.base.kw && ph === "confirmed" && d.kw != null) {
    pts[24] = d.kw;
    pts[23] = (pts[22] + d.kw) / 2;
  }
  const hiD = d.base.kw == null ? 1 : d.base.kw * 1.3;

  const pi = ORDER.indexOf(ph);
  const steps: StepView[] = STEP_DEF.map(([k, l, sub], i) => {
    const done = ph === "failed" ? i <= 1 : pi >= i;
    const fail = ph === "failed" && i === 2;
    const active = fail || (!done && i === pi + 1 && inFlight && ph !== "approval");
    return { l, sub: fail ? "Brak odpowiedzi w 5 s" : sub, t: c.times?.[k as keyof NonNullable<typeof c.times>] ?? "", state: fail ? "fail" : done ? "done" : active ? "active" : "idle", lineDone: done && pi > i };
  });

  const stTxt = stLabel(d.st);
  const stS = d.st === "on" ? "color:#EDEDEF" : d.st === "fault" ? "color:#F58A8A" : "color:#A1A1AA";
  const kwTxt = d.kw == null ? "brak pomiaru mocy" : N(d.kw, 1) + " kW";
  const measT = ph === "confirmed" && c.times?.confirmed ? c.times.confirmed : now ? warsawClock(now, true) : "--:--:--";
  const reqTxt = ph && ph !== "confirmed" ? c.label || "" : "Brak polecenia w toku";
  const sched = d.sched || "Brak harmonogramu";
  const params = d.params.map(([l, v0]) => {
    let v = v0;
    if (d.id === "OSW-HG-01" && isOff) {
      if (l === "Poziom") v = "0 %";
      if (l === "Opraw w pracy") v = "0 z 96 (oświetlenie awaryjne aktywne)";
    }
    if (l === "Tryb" && c.kind === "mode" && ph === "confirmed") v = d.mode;
    return { l, v };
  });
  const log = state.log.filter((l) => l.dev === d.id);
  const autos = state.autos.filter((a) => a.then.includes(d.id) || a.name === d.auto);
  const avoided = d.id === "OSW-HG-01" && state.avoided;
  const hasAutoFix = state.autos.some((a) => a.isNew && a.then.includes("OSW-HG-01"));
  const noCtlTxt = !d.online
    ? "Brak komunikacji od " + d.last + ". Sterowanie niemożliwe; stan rzeczywisty nieznany."
    : d.ctl === "locked"
      ? "Urządzenie bezpieczeństwa lub krytyczne dla pracy obiektu. Zmiany wyłącznie lokalnie, przez uprawnionego technika."
      : "Integracja ma uprawnienia tylko do odczytu.";
  const ctlDisReason = !d.online ? "Urządzenie offline" : inFlight ? "Poprzednie polecenie jest w toku" : undefined;

  return (
    <div style={sx("display:flex;flex-direction:column;gap:16px")}>
      <nav aria-label="Okruszki" className="row" style={{ gap: 14, flexWrap: "wrap" }}>
        <LnkLink href={href.devices()}>← Urządzenia</LnkLink>
        <LnkLink href={href.facility(d.fac, "overview")}>{fac}</LnkLink>
      </nav>
      <div className="row" style={sx("justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px")}>
        <div style={sx("display:flex;flex-direction:column;gap:6px;min-width:0")}>
          <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
            <h1 className="ttl">{d.name}</h1>
            <span className="mono dim">{d.id}</span>
            <DemoTag>Dane demonstracyjne · symulacja</DemoTag>
          </div>
          <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
            <span className="chip">
              <Dot css={onlDot(d.online)} />
              {d.online ? "Online" : "Offline"} · {d.last}
            </span>
            <span className="chip">{fac}</span>
            <span className="chip">{d.cat}</span>
            <span className="chip">{d.proto}</span>
            <span className="chip">{d.kind === "phys" ? "Bramka ESP32 (fizyczna)" : d.kind === "sim" ? "Symulowane" : "Istniejąca automatyka"}</span>
          </div>
        </div>
        <span className="chip" style={sx("height:26px", CTL_S[d.ctl])}>
          {CTL_L[d.ctl]}
        </span>
      </div>

      <TwoCol
        left={
          <>
            <Card>
              <CardHead
                title="Telemetria na żywo · moc, ostatnie 2 h"
                right={
                  <span className="row" style={sx("gap:6px;font-size:11.5px;color:#A1A1AA")}>
                    <Dot color="#46C28E" />
                    odświeżanie co 2 s
                  </span>
                }
              />
              {d.base.kw != null ? (
                <div style={{ padding: "12px 14px 14px" }}>
                  <div style={sx("position:relative;height:150px;margin:0 8px 20px 60px")}>
                    {[
                      ["0", N(hiD, 0) + " kW"],
                      ["50%", N(hiD / 2, 0) + " kW"],
                      ["100%", "0 kW"],
                    ].map(([top, t]) => (
                      <span key={top} className="mono" style={{ ...sx("position:absolute;right:calc(100% + 10px);transform:translateY(-50%);font-size:10.5px;color:#8A8A93"), top }}>
                        {t.replace(" kW", NBSP + "kW")}
                      </span>
                    ))}
                    <span style={sx("position:absolute;left:0;right:0;top:0;height:1px;background:#1A1A1E")} />
                    <span style={sx("position:absolute;left:0;right:0;top:50%;height:1px;background:#1A1A1E")} />
                    <span style={sx("position:absolute;left:0;right:0;bottom:0;height:1px;background:#232327")} />
                    {d.id === "OSW-HG-01" && (
                      <>
                        <span style={sx("position:absolute;left:41.6%;top:0;bottom:0;width:0;border-left:1px dashed #E8A33D")} />
                        <span style={sx("position:absolute;left:calc(41.6% + 6px);top:2px;font-size:10.5px;color:#F0B45C")}>20:30 koniec rezerwacji, obłożenie 0</span>
                      </>
                    )}
                    <svg width="100%" height="150" viewBox="0 0 600 150" preserveAspectRatio="none" style={sx("position:absolute;inset:0;overflow:visible")} role="img" aria-label="Moc urządzenia w ostatnich dwóch godzinach">
                      <path d={AR(pts, 600, 150, 0, hiD, 25)} fill="rgba(237,237,239,.05)" />
                      <path d={LN(pts, 600, 150, 0, hiD, 25)} fill="none" stroke="#EDEDEF" strokeWidth="1.75" vectorEffect="non-scaling-stroke" />
                    </svg>
                    <span className="mono" style={sx("position:absolute;top:calc(100% + 6px);left:0;font-size:10.5px;color:#8A8A93")}>
                      19:40
                    </span>
                    <span className="mono" style={sx("position:absolute;top:calc(100% + 6px);left:50%;transform:translateX(-50%);font-size:10.5px;color:#8A8A93")}>
                      20:40
                    </span>
                    <span className="mono" style={sx("position:absolute;top:calc(100% + 6px);right:0;font-size:10.5px;color:#8A8A93")}>
                      teraz
                    </span>
                  </div>
                </div>
              ) : (
                <div style={sx("padding:24px 14px;color:#8A8A93")}>
                  To urządzenie nie raportuje mocy. Aktualny odczyt:{" "}
                  <span className="mono" style={{ color: "#EDEDEF" }}>
                    {d.mode}
                  </span>
                </div>
              )}
            </Card>

            <Card>
              <CardHead title="Bieżące parametry pracy" />
              <div style={sx("display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0 24px;padding:4px 14px 8px")}>
                <div className="kvl">
                  <span className="mut">Stan potwierdzony</span>
                  <span className="mono" style={sx(stS)}>
                    {stTxt}
                  </span>
                </div>
                <div className="kvl">
                  <span className="mut">Moc</span>
                  <span className="mono">{kwTxt}</span>
                </div>
                <div className="kvl">
                  <span className="mut">Tryb</span>
                  <span>{d.mode}</span>
                </div>
                <div className="kvl">
                  <span className="mut">Harmonogram</span>
                  <span className="mono">{sched}</span>
                </div>
                {params.map((p) => (
                  <div key={p.l} className="kvl">
                    <span className="mut">{p.l}</span>
                    <span style={{ textAlign: "right" }}>{p.v}</span>
                  </div>
                ))}
              </div>
            </Card>

            <Card>
              <CardHead title="Historia poleceń" />
              <TableScroll minWidth={620} caption="Historia poleceń" label="Historia poleceń urządzenia">
                <thead>
                  <tr>
                    <th scope="col" style={{ width: "14%" }}>
                      Czas
                    </th>
                    <th scope="col" style={{ width: "26%" }}>
                      Polecenie
                    </th>
                    <th scope="col" style={{ width: "26%" }}>
                      Źródło
                    </th>
                    <th scope="col" style={{ width: "34%" }}>
                      Wynik
                    </th>
                  </tr>
                </thead>
                <tbody aria-live="polite">
                  {log.map((l, i) => (
                    <tr key={log.length - i}>
                      <RowTh style={{ fontWeight: 400, fontSize: 12 }}>
                        <span className="mono">{l.t}</span>
                      </RowTh>
                      <td>{l.a}</td>
                      <td className="mut">{l.by}</td>
                      <td style={sx("white-space:normal", logColor(l.r))}>{l.r}</td>
                    </tr>
                  ))}
                  {log.length === 0 && (
                    <tr>
                      <td colSpan={4} style={{ padding: 14, color: "#8A8A93" }}>
                        Brak poleceń dla tego urządzenia.
                      </td>
                    </tr>
                  )}
                </tbody>
              </TableScroll>
            </Card>

            <div style={sx("display:flex;flex-wrap:wrap;gap:16px")}>
              <Card style={{ flex: "1 1 280px" }}>
                <CardHead title="Ostatnie awarie" />
                {d.fails.map(([dt, t, r]) => (
                  <div key={dt + t} className="row" style={sx("padding:8px 14px;border-bottom:1px solid #1A1A1E;gap:10px;font-size:12.5px")}>
                    <span className="mono dim" style={{ fontSize: 11.5 }}>
                      {dt}
                    </span>
                    <span style={{ flex: 1 }}>{t}</span>
                    <span className="dim" style={{ fontSize: 11.5 }}>
                      {r}
                    </span>
                  </div>
                ))}
                {d.fails.length === 0 && <div style={sx("padding:14px;color:#8A8A93;font-size:12.5px")}>Brak awarii w ostatnich 12 mies.</div>}
              </Card>
              <Card style={{ flex: "1 1 280px" }}>
                <CardHead title="Przypisane automatyzacje" />
                {autos.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className="nv"
                    style={sx("height:auto;padding:8px 14px;border-radius:0;color:#EDEDEF;border-bottom:1px solid #1A1A1E;justify-content:space-between")}
                    onClick={() => ctl.go(href.automations(), { autoSel: a.id })}
                  >
                    <span>{a.name}</span>
                    <span className="dim" style={{ fontSize: 11.5 }}>
                      {a.on ? "Aktywna" : "Wyłączona"}
                    </span>
                  </button>
                ))}
                {autos.length === 0 && <div style={sx("padding:14px;color:#8A8A93;font-size:12.5px")}>Brak automatyzacji</div>}
              </Card>
            </div>
          </>
        }
        right={
          <>
            <Card as="section" aria-labelledby="rc-h" style={{ borderColor: "#2E2E33" }}>
              <CardHead id="rc-h" title="Sterowanie zdalne" />
              <div style={sx("padding:14px;display:flex;flex-direction:column;gap:12px")}>
                <div className="g2f">
                  <StateBox label="Stan rzeczywisty (pomiar)">
                    <span className="mono" style={sx("font-size:15px;font-weight:600", stS)} aria-live="polite">
                      {stTxt}
                    </span>
                    <span className="mono dim" style={{ fontSize: 11 }}>
                      {kwTxt} · {measT}
                    </span>
                  </StateBox>
                  <StateBox label="Żądany stan">
                    <span style={sx("font-size:13px;font-weight:500")}>{reqTxt}</span>
                  </StateBox>
                </div>
                {ph && <PhaseBox kind={ph === "failed" ? "fail" : ph === "confirmed" ? "ok" : "wait"}>{PHASE_TXT[ph]}</PhaseBox>}
                {(d.ctl === "control" || d.ctl === "approval") && (
                  <div className="g2f">
                    <Btn style={{ height: 34 }} disabled={!canCtl || d.st === "on"} title={ctlDisReason ?? (d.st === "on" ? "Urządzenie jest już włączone" : undefined)} onClick={() => ctl.sendCmd(d.id, "power", "on", "Włącz")}>
                      Włącz
                    </Btn>
                    <Btn style={{ height: 34 }} disabled={!canCtl || isOff} title={ctlDisReason ?? (isOff ? "Urządzenie jest już wyłączone" : undefined)} onClick={() => ctl.sendCmd(d.id, "power", "off", "Wyłącz")}>
                      Wyłącz
                    </Btn>
                    <Btn style={{ height: 34 }} disabled={!canCtl} title={ctlDisReason} aria-expanded={state.modeOpen && canCtl} onClick={() => ctl.setUi((s) => ({ modeOpen: !s.modeOpen, schedOpen: false }))}>
                      Zmień tryb
                    </Btn>
                    <Btn style={{ height: 34 }} disabled={!canCtl} title={ctlDisReason} aria-expanded={state.schedOpen && canCtl} onClick={() => ctl.setUi((s) => ({ schedOpen: !s.schedOpen, modeOpen: false }))}>
                      Zmień harmonogram
                    </Btn>
                  </div>
                )}
                {state.modeOpen && canCtl && (
                  <div role="group" aria-labelledby="mode-l" style={sx("display:flex;flex-direction:column;gap:6px")}>
                    <span className="fl" id="mode-l">
                      Wybierz tryb pracy
                    </span>
                    {(d.modes ?? []).length === 0 && <span className="dim">Urządzenie nie ma zdefiniowanych trybów.</span>}
                    {(d.modes ?? []).map((m) => (
                      <Opt key={m} on={m === d.mode} style={m === d.mode ? { background: "#111113" } : undefined} onClick={() => m !== d.mode && ctl.sendCmd(d.id, "mode", m, "Zmiana trybu: " + m)}>
                        {m}
                      </Opt>
                    ))}
                  </div>
                )}
                {state.schedOpen && canCtl && (
                  <div style={sx("display:flex;flex-direction:column;gap:8px")}>
                    <span className="fl">Harmonogram pracy (obecnie {sched})</span>
                    <div className="row">
                      <SrOnly as="label" htmlFor="sf">
                        Od
                      </SrOnly>
                      <Input id="sf" className="mono" type="time" value={state.schedFrom} onChange={(e) => ctl.setUi({ schedFrom: e.target.value })} />
                      <span className="dim">do</span>
                      <SrOnly as="label" htmlFor="st">
                        Do
                      </SrOnly>
                      <Input id="st" className="mono" type="time" value={state.schedTo} onChange={(e) => ctl.setUi({ schedTo: e.target.value })} />
                    </div>
                    <Btn
                      variant="primary"
                      disabled={!state.schedFrom || !state.schedTo}
                      onClick={() => ctl.sendCmd(d.id, "sched", state.schedFrom + "–" + state.schedTo, "Zmiana harmonogramu: " + state.schedFrom + "–" + state.schedTo)}
                    >
                      Wyślij nowy harmonogram
                    </Btn>
                  </div>
                )}
                {(!d.online || d.ctl === "locked" || d.ctl === "read") && <NoControl role="note">{noCtlTxt}</NoControl>}
                {ph === "approval" && (
                  <div style={sx("display:flex;flex-direction:column;gap:8px;border:1px solid rgba(232,163,61,.35);border-radius:6px;padding:10px")}>
                    <span style={{ fontSize: 12.5 }}>Polecenie „{reqTxt}” czeka na zatwierdzenie kierownika obiektu.</span>
                    <Btn variant="primary" style={{ alignSelf: "flex-start" }} onClick={() => ctl.approveCmd(d.id)}>
                      Zatwierdź jako kierownik
                    </Btn>
                  </div>
                )}
                <Stepper steps={steps} />
                {ph === "failed" && (
                  <FailBox
                    title="Polecenie nie zostało potwierdzone"
                    action={
                      <Btn style={{ alignSelf: "flex-start" }} onClick={() => ctl.retryCmd(d.id)}>
                        Ponów polecenie
                      </Btn>
                    }
                  >
                    Nie wiemy, czy urządzenie zmieniło stan. Ostatni potwierdzony pomiar: {stTxt}, {kwTxt}. Nie traktujemy polecenia jako wykonanego.
                  </FailBox>
                )}
              </div>
            </Card>

            {avoided && (
              <Card style={{ borderColor: "rgba(232,163,61,.35)" }}>
                <CardHead title="Szacowany unikniony koszt" right={<span className="tag te">Szacowane</span>} />
                <div style={{ padding: "4px 14px 8px" }}>
                  <div className="kvl">
                    <span className="mut">Na godzinę (45,9 kW × 0,92 zł/kWh)</span>
                    <span className="mono">{"44,16" + NBSP + "zł"}</span>
                  </div>
                  <div className="kvl">
                    <span className="mut">Do zamknięcia obiektu, 23:00</span>
                    <span className="mono" style={{ fontWeight: 600 }}>
                      {"58,88" + NBSP + "zł"}
                    </span>
                  </div>
                  <div className="kvl">
                    <span className="mut">Miesięcznie przy powtarzalności 19 zdarzeń</span>
                    <span className="mono" style={{ whiteSpace: "nowrap" }}>{"1" + NBSP + "170" + NBSP + "zł"}</span>
                  </div>
                </div>
                <p className="dim" style={sx("font-size:11.5px;padding:0 14px 10px")}>
                  Wartość zostanie zweryfikowana licznikiem EM-HG-0 jutro o 06:00 i dopiero wtedy trafi do oszczędności zmierzonych.
                </p>
                <div style={sx("padding:0 14px 14px;display:flex;flex-direction:column;gap:8px")}>
                  {!hasAutoFix ? (
                    <Btn variant="primary" style={{ height: 34 }} onClick={() => ctl.newDraft("light", "globus", "OSW-HG-01")}>
                      Utwórz automatyzację zapobiegającą powtórce
                    </Btn>
                  ) : (
                    <>
                      <div style={sx("font-size:12.5px;color:#6FD3A6")}>Automatyzacja zapobiegawcza jest aktywna.</div>
                      <Btn variant="primary" style={{ height: 34 }} onClick={() => ctl.go(href.finance(), { finTab: "roi" })}>
                        Przejdź do finansów i zwrotu kwartalnego
                      </Btn>
                    </>
                  )}
                </div>
              </Card>
            )}
            <p className="dim" style={{ fontSize: 11.5 }}>
              To urządzenie pochodzi z danych demonstracyjnych — polecenia i pomiary są symulowane w przeglądarce. Prawdziwe sterowniki ESP32 znajdziesz w sekcji{" "}
              <Link href={href.devices() + "#esp32-h"} className="lnk" style={{ fontSize: 11.5 }}>
                Fizyczne ESP32 w systemie
              </Link>
              .
            </p>
          </>
        }
      />
    </div>
  );
}
