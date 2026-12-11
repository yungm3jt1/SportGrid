"use client";

/**
 * DEMO: ekran „Obiekt” (Main.dc.html 851–1047) — nagłówek ze zdjęciem/metadanymi i 8 zakładek w URL (?tab=…).
 * Wartości pochodne liczone wzorami prototypu (fd w renderVals, linie 2416–2438).
 */
import Link from "next/link";
import type { ReactNode } from "react";
import {
  Btn,
  BtnLink,
  Card,
  CardHead,
  Chip,
  Dot,
  FAC_TABS,
  Kpi,
  KpiStrip,
  Kvl,
  LineChart,
  LnkLink,
  RowLink,
  RowTh,
  TabLinks,
  TableScroll,
  Tag,
  href,
  sx,
  useControl,
  type FacTab,
} from "@/components/control-ui";
import { FIN, MAINT } from "@/lib/demo/control/data";
import { AR, LN, N, ZL } from "@/lib/demo/control/format";
import { OPP_DONE, devRowView, oppView, type FacView } from "@/lib/demo/control/state";

const DAYS = ["04.12", "05.12", "06.12", "07.12", "08.12", "09.12", "10.12"];

/** Wykres 7 dni (dv = ten tydzień, dl = poprzedni) — wzór prototypu. */
function weekSeries(f: FacView, avoided: boolean) {
  const fr = f.raw;
  const base = (fr.kw || 0) * 19.2;
  const dv: number[] = [];
  const dl: number[] = [];
  for (let i = 0; i < 7; i++) {
    dv.push(base * (1 + 0.07 * Math.sin(i * 1.9 + fr.x)));
    dl.push(base * 1.06 * (1 + 0.05 * Math.sin(i * 1.3 + fr.y)));
  }
  if (f.id === "globus" && avoided) dv[6] = dv[6] - 45.9 * 1.33;
  const hiF = Math.max(...dv, ...dl) * 1.15 || 1;
  const sv = dv.reduce((a, b) => a + b, 0);
  const sl = dl.reduce((a, b) => a + b, 0);
  return {
    hA: LN(dv, 600, 140, 0, hiF, 7),
    hAA: AR(dv, 600, 140, 0, hiF, 7),
    hB: LN(dl, 600, 140, 0, hiF, 7),
    hMax: N(hiF, 0) + " kWh",
    hMid: N(hiF / 2, 0) + " kWh",
    weekSum: N(sv, 0) + " kWh",
    weekDelta: N((sv / sl - 1) * 100, 1) + " %",
  };
}

/** Obłożenie wg godzin 6–22 (17 słupków) — wzór prototypu. */
function hoursOcc(f: FacView) {
  const out: { h: string; vv: number }[] = [];
  for (let hh = 6; hh < 23; hh++) {
    let vv = f.occ == null ? 0 : Math.max(4, Math.round(55 + 40 * Math.sin((hh - 9) / 4) + (hh >= 17 && hh <= 20 ? 25 : 0) - (hh < 8 ? 30 : 0)));
    if (f.id === "globus" && hh >= 21) vv = 0;
    if (f.id === "arena") vv = hh >= 17 && hh < 20 ? 12 : 2;
    out.push({ h: String(hh), vv });
  }
  return out;
}

const TH = ({ w, right, children }: { w: string; right?: boolean; children: ReactNode }) => (
  <th scope="col" style={{ width: w, textAlign: right ? "right" : undefined }}>
    {children}
  </th>
);

export function FacilityDetail({ f, tab }: { f: FacView; tab: FacTab }) {
  const ctl = useControl();
  const { state: s, devs, devById, fname, setUi, editFacility, newDraft, approveOpp } = ctl;
  const fr = f.raw;
  const avoided = s.avoided;
  const fin = FIN[f.id];

  const tiles = fr.tiles.map(([l, v, flag]) => {
    if (f.id === "globus" && avoided && l === "Oświetlenie hali") return { l, v: "2,1 kW (WYŁ)", vStyle: "color:#EDEDEF", tag: "Po zmianie" };
    return { l, v, vStyle: flag === "warn" ? "color:#F0B45C" : flag === "crit" ? "color:#F58A8A" : "color:#EDEDEF", tag: flag === "warn" ? "Uwaga" : flag === "crit" ? "Krytyczne" : "" };
  });
  const infra = fr.infra.map(([n, v0, st0, devId]) => {
    let st: string = st0;
    let v = v0;
    if (f.id === "globus" && avoided && devId === "OSW-HG-01") {
      st = "ok";
      v = "WYŁ, potwierdzone pomiarem 2,1 kW";
    }
    return { n, v, color: st === "ok" ? "#46C28E" : st === "crit" ? "#F06363" : "#E8A33D", dev: devId && devById(devId) ? devId : "" };
  });
  const opps = s.opps.filter((o) => o.fac === f.id && o.st !== "Odrzucona").map((o) => oppView(o, fname));
  const autos = s.autos.filter((a) => a.fac === f.id || (a.fac === "pools" && f.type === "Pływalnia") || a.fac === "all");
  const autoN = autos.filter((a) => a.on).length;
  const fDevs = devs.filter((d) => d.fac === f.id);
  const newAuto = () => newDraft("light", f.id, fDevs.length ? fDevs[0].id : "");
  const autoLink = (id: string) => ({ href: href.automations(), onClick: () => setUi({ autoSel: id }) });

  return (
    <div style={sx("display:flex;flex-direction:column;gap:16px")}>
      <div>
        <LnkLink href={href.facilities()}>← Wszystkie obiekty</LnkLink>
      </div>
      <div style={sx("display:flex;gap:18px;flex-wrap:wrap;align-items:stretch")}>
        <div style={sx("width:200px;height:132px;border-radius:8px;border:1px solid #222226;background:#0F0F11;position:relative;overflow:hidden;flex:none")}>
          <svg width="200" height="132" viewBox="0 0 200 132" aria-hidden="true">
            <g fill="none" stroke="#2A2A30" strokeWidth={1}>
              <path d="M0 104H200" />
              <path d="M24 104V58L100 30L176 58V104" />
              <path d="M24 58H176" />
              <path d="M44 104V72H156V104" />
              <path d="M70 72V104M100 72V104M130 72V104" />
            </g>
          </svg>
          <span style={sx("position:absolute;left:10px;bottom:8px;font-size:11px;color:#8A8A93")}>Zdjęcia obiektu: brak · dodaj w Ustawieniach</span>
        </div>
        <div style={sx("flex:1 1 420px;min-width:0;display:flex;flex-direction:column;gap:8px")}>
          <div className="row" style={sx("justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px")}>
            <div style={sx("display:flex;flex-direction:column;gap:4px;min-width:0")}>
              <div className="row" style={sx("gap:10px;flex-wrap:wrap")}>
                <h1 className="ttl">{f.name}</h1>
                <Chip>
                  <Dot css={f.dot} />
                  {f.stL}
                </Chip>
                <span className="tag tp">Dane demonstracyjne</span>
              </div>
              <span className="mut">
                {f.type} · {f.addr}
              </span>
            </div>
            <div className="row" style={{ flexWrap: "wrap" }}>
              <Btn onClick={() => editFacility(f.id)}>Edytuj obiekt</Btn>
              <Btn onClick={newAuto}>Nowa automatyzacja</Btn>
            </div>
          </div>
          <div style={sx("display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:4px 20px;margin-top:4px")}>
            <div style={sx("display:flex;flex-direction:column")}>
              <span className="ks">Kierownik</span>
              <span>{f.mgr}</span>
            </div>
            <div style={sx("display:flex;flex-direction:column")}>
              <span className="ks">Godziny pracy</span>
              <span className="mono">{f.hours}</span>
            </div>
            <div style={sx("display:flex;flex-direction:column")}>
              <span className="ks">Pojemność</span>
              <span>{f.capTxt}</span>
            </div>
            <div style={sx("display:flex;flex-direction:column")}>
              <span className="ks">Powierzchnia</span>
              <span>{f.area}</span>
            </div>
            <div style={sx("display:flex;flex-direction:column;grid-column:span 2")}>
              <span className="ks">Podłączone systemy</span>
              <span>{f.sys}</span>
            </div>
          </div>
        </div>
      </div>

      <TabLinks items={FAC_TABS} value={tab} hrefFor={(k) => href.facility(f.id, k)} label="Sekcje obiektu" />

      {tab === "overview" && (
        <div style={sx("display:flex;flex-direction:column;gap:16px")}>
          <KpiStrip label="Wskaźniki obiektu">
            <Kpi first label="Obłożenie teraz" value={f.occTxt} sub={`${f.occPctTxt} pojemności`} />
            <Kpi label="Moc teraz" value={f.kwTxt} sub="pomiar z licznika głównego" />
            <Kpi label="Energia dziś" tag="measured" value={f.eTxt} sub="od 00:00" />
            <Kpi label="Woda dziś" tag="measured" value={f.wTxt} sub="woda i ścieki" />
            <Kpi label="Automatyzacje" value={String(autoN)} sub="aktywnych reguł" />
          </KpiStrip>
          <div style={sx("display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start")}>
            <div style={sx("flex:999 1 520px;min-width:0;display:flex;flex-direction:column;gap:16px")}>
              <Card as="section" aria-labelledby="fd-tel">
                <CardHead id="fd-tel" title="Telemetria obiektu" right={<span className="tag tp">Demo</span>} />
                <div style={sx("display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr))")}>
                  {tiles.map((t) => (
                    <div key={t.l} style={sx("padding:12px 14px;border-bottom:1px solid #1A1A1E;border-right:1px solid #1A1A1E;display:flex;flex-direction:column;gap:3px")}>
                      <div className="row" style={{ justifyContent: "space-between" }}>
                        <span className="ks">{t.l}</span>
                        {t.tag && <span className="tag te">{t.tag}</span>}
                      </div>
                      <span className="mono" style={sx("font-size:17px;font-weight:600", t.vStyle)}>
                        {t.v}
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
              <Card as="section" aria-labelledby="fd-week">
                <CardHead
                  id="fd-week"
                  title="Zużycie energii, 7 dni"
                  right={
                    <div className="row" style={sx("gap:14px;font-size:11.5px;color:#A1A1AA")}>
                      <span className="row" style={{ gap: 6 }}>
                        <span aria-hidden="true" style={sx("width:16px;height:2px;background:#EDEDEF")} />
                        Ten tydzień
                      </span>
                      <span className="row" style={{ gap: 6 }}>
                        <span aria-hidden="true" style={sx("width:16px;border-top:2px dashed #6B6B73")} />
                        Poprzedni tydzień
                      </span>
                    </div>
                  }
                />
                {fr.kw != null ? (
                  <WeekChart f={f} avoided={avoided} />
                ) : (
                  <div style={sx("padding:28px 14px;color:#8A8A93")}>Brak danych: obiekt nie przesyła pomiarów energii.</div>
                )}
              </Card>
            </div>
            <div style={sx("flex:1 1 340px;min-width:0;display:flex;flex-direction:column;gap:16px")}>
              <Card as="section" aria-labelledby="fd-infra">
                <CardHead id="fd-infra" title="Stan infrastruktury" />
                {infra.map((i) => (
                  <div key={i.n} className="row" style={sx("padding:9px 14px;border-bottom:1px solid #1A1A1E;align-items:flex-start;gap:10px")}>
                    <Dot style={{ marginTop: 5, background: i.color }} />
                    <div style={sx("flex:1;min-width:0;display:flex;flex-direction:column;gap:1px")}>
                      <span style={{ fontSize: 12.5 }}>{i.n}</span>
                      <span style={sx("font-size:11.5px;color:#A1A1AA")}>{i.v}</span>
                    </div>
                    {i.dev && (
                      <BtnLink href={href.device(i.dev)} size="sm" aria-label={`Urządzenie: ${i.n}`}>
                        Urządzenie
                      </BtnLink>
                    )}
                  </div>
                ))}
                {infra.length === 0 && <div style={sx("padding:14px;color:#8A8A93;font-size:12px")}>Brak skonfigurowanej infrastruktury.</div>}
              </Card>
              {opps.length > 0 && (
                <Card as="section" aria-labelledby="fd-opps" style={{ borderColor: "#2E2E33" }}>
                  <CardHead id="fd-opps" title="Szanse finansowe" />
                  {opps.map((o) => (
                    <div key={o.id} style={sx("padding:11px 14px;border-bottom:1px solid #1A1A1E;display:flex;flex-direction:column;gap:7px")}>
                      <div className="row" style={sx("justify-content:space-between;gap:8px")}>
                        <span style={{ fontWeight: 600 }}>{o.title}</span>
                        <Chip css={o.stS}>{o.st}</Chip>
                      </div>
                      <span className="mut" style={{ fontSize: 12 }}>
                        {o.problem}
                      </span>
                      <div className="row" style={{ gap: 6 }}>
                        <span className="mono" style={{ fontWeight: 600 }}>
                          {o.benTxt}
                        </span>
                        <Tag kind="estimated" />
                        <span className="dim" style={{ fontSize: 11.5 }}>
                          pewność {o.confTxt}
                        </span>
                      </div>
                      {!OPP_DONE.includes(o.st) && (
                        <div className="row" style={{ flexWrap: "wrap" }}>
                          <Btn variant="primary" size="sm" onClick={() => approveOpp(o.id)}>
                            Zatwierdź działanie
                          </Btn>
                          {o.hasDev && (
                            <BtnLink href={href.device(o.dev)} size="sm">
                              Sprawdź urządzenie
                            </BtnLink>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </Card>
              )}
              <Card as="section" aria-labelledby="fd-inc">
                <CardHead id="fd-inc" title="Ostatnie zdarzenia" />
                {fr.inc.map(([d, t, st], i) => (
                  <div key={i} className="row" style={sx("padding:8px 14px;border-bottom:1px solid #1A1A1E;gap:10px;font-size:12.5px")}>
                    <span className="mono dim" style={{ fontSize: 11.5 }}>
                      {d}
                    </span>
                    <span style={{ flex: 1 }}>{t}</span>
                    <span style={sx("font-size:11.5px", st === "Otwarte" ? "color:#F0B45C" : "color:#8A8A93")}>{st}</span>
                  </div>
                ))}
                {fr.inc.length === 0 && <div style={sx("padding:14px;color:#8A8A93;font-size:12px")}>Brak zdarzeń.</div>}
              </Card>
              <Card as="section" aria-labelledby="fd-autos">
                <CardHead id="fd-autos" title="Automatyzacje" right={<button type="button" className="lnk" onClick={newAuto}>Dodaj</button>} />
                {autos.map((a) => (
                  <Link
                    key={a.id}
                    {...autoLink(a.id)}
                    className="nv"
                    style={sx("height:auto;padding:8px 14px;border-radius:0;align-items:flex-start;color:#EDEDEF;border-bottom:1px solid #1A1A1E")}
                  >
                    <Dot style={{ marginTop: 5, background: a.on ? "#46C28E" : "#52525B" }} />
                    <span style={sx("display:flex;flex-direction:column;min-width:0")}>
                      <span style={{ fontSize: 12.5 }}>{a.name}</span>
                      <span style={sx("font-size:11.5px;color:#8A8A93;white-space:normal")}>{a.then}</span>
                    </span>
                    <span className="sgc-sr">{a.on ? " (aktywna)" : " (wyłączona)"}</span>
                  </Link>
                ))}
                {autos.length === 0 && <div style={sx("padding:14px;color:#8A8A93;font-size:12px")}>Brak automatyzacji.</div>}
              </Card>
            </div>
          </div>
        </div>
      )}

      {tab === "telemetry" && (
        <Card as="section" aria-labelledby="fd-live">
          <CardHead id="fd-live" title="Telemetria na żywo" right={<span className="dim" style={{ fontSize: 12 }}>Odświeżanie co 2–60 s, zależnie od integracji</span>} />
          <div style={sx("display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))")}>
            {tiles.map((t) => (
              <div key={t.l} style={sx("padding:16px;border-bottom:1px solid #1A1A1E;border-right:1px solid #1A1A1E;display:flex;flex-direction:column;gap:4px")}>
                <span className="ks">{t.l}</span>
                <span className="mono" style={sx("font-size:22px;font-weight:600", t.vStyle)}>
                  {t.v}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === "devices" && (
        <div className="card">
          <TableScroll minWidth={900} label="Urządzenia obiektu">
            <thead>
              <tr>
                <TH w="30%">Urządzenie</TH>
                <TH w="14%">Kategoria</TH>
                <TH w="12%">Protokół</TH>
                <TH w="12%">Połączenie</TH>
                <TH w="12%">Stan</TH>
                <TH w="8%" right>
                  Moc
                </TH>
                <TH w="12%">Uprawnienia</TH>
              </tr>
            </thead>
            <tbody>
              {fDevs
                .map((d) => devRowView(d, fname))
                .map((d) => (
                  <tr key={d.id}>
                    <RowTh>
                      <div style={sx("display:flex;flex-direction:column")}>
                        <RowLink href={href.device(d.id)}>{d.name}</RowLink>
                        <span className="mono" style={sx("font-size:11px;color:#8A8A93;font-weight:400")}>
                          {d.id}
                        </span>
                      </div>
                    </RowTh>
                    <td className="mut">{d.cat}</td>
                    <td className="mut">{d.proto}</td>
                    <td>
                      <span className="row" style={{ gap: 6 }}>
                        <Dot css={d.onlDot} />
                        {d.onl}
                      </span>
                    </td>
                    <td style={sx(d.stS)} aria-live="polite">
                      {d.stL}
                    </td>
                    <td className="mono" style={{ textAlign: "right" }}>
                      {d.kw}
                    </td>
                    <td style={sx("font-size:12px", d.ctlS)}>{d.ctl}</td>
                  </tr>
                ))}
            </tbody>
          </TableScroll>
          {fDevs.length === 0 && <div style={sx("padding:24px;color:#8A8A93")}>Brak urządzeń. Dodaj integrację lub rekordy urządzeń w kreatorze.</div>}
        </div>
      )}

      {tab === "automations" && (
        <Card as="section" aria-labelledby="fd-autos2">
          <CardHead
            id="fd-autos2"
            title="Automatyzacje obiektu"
            right={
              <Btn variant="primary" size="sm" onClick={newAuto}>
                Nowa automatyzacja
              </Btn>
            }
          />
          {autos.map((a) => (
            <Link
              key={a.id}
              {...autoLink(a.id)}
              className="nv"
              style={sx("height:auto;padding:10px 14px;border-radius:0;align-items:flex-start;color:#EDEDEF;border-bottom:1px solid #1A1A1E")}
            >
              <Dot style={{ marginTop: 5, background: a.on ? "#46C28E" : "#52525B" }} />
              <span style={sx("display:flex;flex-direction:column;flex:1;min-width:0")}>
                <span>{a.name}</span>
                <span style={sx("font-size:12px;color:#8A8A93;white-space:normal")}>{a.then}</span>
              </span>
              <span className="dim" style={{ fontSize: 12 }}>
                {a.on ? "Aktywna" : "Wyłączona"}
              </span>
            </Link>
          ))}
          {autos.length === 0 && <div style={sx("padding:20px;color:#8A8A93")}>Brak automatyzacji dla obiektu.</div>}
        </Card>
      )}

      {tab === "finance" && (
        <div style={sx("display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start")}>
          <Card as="section" aria-labelledby="fd-fin" style={sx("flex:1 1 420px")}>
            <CardHead id="fd-fin" title="Wynik finansowy, listopad 2026" right={<Tag kind="measured" />} />
            {fin ? (
              <div style={sx("padding:4px 14px 8px")}>
                {(() => {
                  const media = fin.en + fin.heat + fin.water;
                  const rows: [string, string][] = [
                    ["Energia elektryczna", ZL(fin.en)],
                    ["Ciepło", ZL(fin.heat)],
                    ["Woda i ścieki", ZL(fin.water)],
                    ["Koszty mediów razem", ZL(media)],
                    ["Budżet mediów", ZL(fin.bud)],
                    ["Odchylenie od budżetu", N((media / fin.bud) * 100 - 100, 1) + " %"],
                    ["Przychód", ZL(fin.rev)],
                    ["Koszt mediów na wizytę", ZL(media / fin.vis, 2)],
                    ["Koszt mediów na godzinę pracy", ZL(media / fin.hrs)],
                    ["Koszt integracji (jednorazowo)", ZL(fin.integ)],
                  ];
                  return rows.map(([l, v]) => <Kvl key={l} label={l} value={v} />);
                })()}
              </div>
            ) : (
              <div style={sx("padding:20px;color:#8A8A93")}>Brak danych finansowych. Uzupełnij parametry ekonomiczne lub zaimportuj faktury.</div>
            )}
          </Card>
          <Card as="section" aria-labelledby="fd-rec" style={sx("flex:1 1 360px")}>
            <CardHead id="fd-rec" title="Rekomendacje dla obiektu" />
            {opps.map((o) => (
              <div key={o.id} style={sx("padding:10px 14px;border-bottom:1px solid #1A1A1E;display:flex;justify-content:space-between;gap:12px")}>
                <span>{o.title}</span>
                <span className="row" style={{ gap: 6 }}>
                  <span className="mono">{o.benTxt}</span>
                  <Tag kind="estimated" />
                </span>
              </div>
            ))}
            {opps.length === 0 && <div style={sx("padding:20px;color:#8A8A93")}>Brak otwartych rekomendacji</div>}
          </Card>
        </div>
      )}

      {tab === "occupancy" && <OccupancyCard f={f} />}

      {tab === "maint" && (
        <Card as="section" aria-labelledby="fd-mnt">
          <CardHead id="fd-mnt" title="Urządzenia w rejestrze utrzymania" />
          {(() => {
            const rows = MAINT.filter((m) => m.fac === f.id);
            return (
              <>
                <TableScroll minWidth={760} label="Rejestr utrzymania obiektu">
                  <thead>
                    <tr>
                      <TH w="30%">Urządzenie</TH>
                      <TH w="18%">Gwarancja do</TH>
                      <TH w="18%">Następny przegląd</TH>
                      <TH w="16%">Koszt</TH>
                      <TH w="18%">Wykonawca</TH>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((m) => (
                      <tr key={m.eq}>
                        <RowTh>{m.eq}</RowTh>
                        <td className="mono">{m.war}</td>
                        <td className="mono">{m.next}</td>
                        <td>{m.cost}</td>
                        <td className="mut">{m.tech}</td>
                      </tr>
                    ))}
                  </tbody>
                </TableScroll>
                {rows.length === 0 && <div style={sx("padding:24px;color:#8A8A93")}>Brak urządzeń w rejestrze utrzymania tego obiektu.</div>}
              </>
            );
          })()}
        </Card>
      )}

      {tab === "settings" && (
        <Card as="section" aria-labelledby="fd-set" style={sx("max-width:720px")}>
          <CardHead
            id="fd-set"
            title="Ustawienia obiektu"
            right={
              <Btn size="sm" onClick={() => editFacility(f.id)}>
                Edytuj w kreatorze
              </Btn>
            }
          />
          <div style={sx("padding:4px 14px 8px")}>
            <Kvl label="Nazwa" value={f.name} mono={false} />
            <Kvl label="Typ" value={f.type} mono={false} />
            <Kvl label="Adres" value={f.addr} mono={false} />
            <Kvl label="Kierownik" value={f.mgr} mono={false} />
            <Kvl label="Godziny pracy" value={f.hours} />
            <Kvl label="Polecenia zdalne" value="Urządzenia krytyczne zablokowane; niekrytyczne wg uprawnień" mono={false} />
            <Kvl
              label="Zdjęcia obiektu"
              mono={false}
              valueStyle={{ textAlign: "right" }}
              value={
                <>
                  Zdjęcia zapisuje się dla obiektów pilotażowych w systemie ·{" "}
                  <LnkLink href={href.facilities() + "#pilot"}>wybierz obiekt pilotażowy</LnkLink>
                </>
              }
            />
          </div>
        </Card>
      )}
    </div>
  );
}

function WeekChart({ f, avoided }: { f: FacView; avoided: boolean }) {
  const w = weekSeries(f, avoided);
  return (
    <div style={sx("padding:12px 14px 14px;display:flex;flex-direction:column;gap:10px")}>
      <div className="row" style={{ gap: 28 }}>
        <div style={sx("display:flex;flex-direction:column")}>
          <span className="ks">Suma 7 dni</span>
          <span className="mono" style={{ fontWeight: 600 }}>
            {w.weekSum}
          </span>
        </div>
        <div style={sx("display:flex;flex-direction:column")}>
          <span className="ks">Zmiana tydzień do tygodnia</span>
          <span className="mono" style={{ fontWeight: 600 }}>
            {w.weekDelta}
          </span>
        </div>
      </div>
      <LineChart
        W={600}
        H={140}
        boxStyle={sx("margin:0 8px 20px 70px")}
        ariaLabel="Zużycie energii obiektu w ostatnich 7 dniach"
        yTicks={[
          { l: w.hMax, at: 0 },
          { l: w.hMid, at: 50 },
        ]}
        xTicks={DAYS.map((d, i) => ({ l: d, at: (i / 6) * 100 }))}
        paths={[
          { d: w.hAA, fill: "rgba(237,237,239,.05)" },
          { d: w.hB, stroke: "#6B6B73", width: 1.5, dash: "4 4" },
          { d: w.hA, stroke: "#EDEDEF", width: 1.75 },
        ]}
      >
        <span aria-hidden="true" style={sx("position:absolute;left:0;right:0;bottom:0;height:1px;background:#232327")} />
      </LineChart>
    </div>
  );
}

function OccupancyCard({ f }: { f: FacView }) {
  const hrs = hoursOcc(f);
  return (
    <Card as="section" aria-labelledby="fd-occ">
      <CardHead id="fd-occ" title="Obłożenie dziś wg godzin" right={<span className="dim" style={{ fontSize: 12 }}>Ciemniejsze słupki: poniżej 25 % pojemności</span>} />
      <div
        role="img"
        aria-label={"Obłożenie dziś wg godzin: " + hrs.map((h) => `${h.h}:00 ${h.vv} %`).join(", ")}
        style={sx("padding:16px 14px 12px;display:grid;grid-template-columns:repeat(17,minmax(0,1fr));gap:6px;height:220px;align-items:end")}
      >
        {hrs.map((h) => (
          <div key={h.h} aria-hidden="true" style={sx("display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;justify-content:flex-end")}>
            <span className="mono" style={sx("font-size:10px;color:#8A8A93")}>
              {h.vv} %
            </span>
            <div style={sx("width:100%;border-radius:3px 3px 0 0", "height:" + Math.min(100, h.vv) + "%;background:" + (h.vv < 25 ? "#3A3A40" : "#B4B4BC"))} />
            <span className="mono" style={sx("font-size:10.5px;color:#8A8A93")}>
              {h.h}
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}
