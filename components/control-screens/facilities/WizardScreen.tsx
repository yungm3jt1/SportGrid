"use client";

/**
 * DEMO: Kreator obiektu CONTROL (Main.dc.html 1048–1275, logika wizVals 2621–2662) — 6 kroków, stan w useControl().state.wiz.
 * Nic tu nie trafia do bazy: zapis tworzy obiekt demo („W konfiguracji”). Prawdziwy obiekt pilotażowy → /operator/facilities/pilot.
 * Poprawki prototypu: edycja aktualizuje obiekt (bez duplikatu), pole „Użytkownik” dla uwierzytelniania login+hasło,
 * martwe przyciski importu pliku z wyjaśnieniem, liczebniki, limit zdjęć = liczba miejsc podglądu, a11y (etykiety, aria-live, role).
 */
import { useEffect, useRef, type ChangeEvent, type CSSProperties, type ReactNode } from "react";
import { Btn, BtnLink, CheckTile, LiveRegion, Opt, SrOnly, TableScroll, Toggle, href, sx, useControl } from "@/components/control-ui";
import { MAPOPTS, POINTS } from "@/lib/demo/control/constants";
import { NBSP, PL, plural, pluralN } from "@/lib/demo/control/format";
import { PROTOCOLS, autoMapPoint, wizardPoints } from "@/lib/demo/control/state";
import type { WizardState } from "@/lib/demo/control/types";
import { WizardMap } from "./maps";

const STEPS = ["Podstawowe informacje", "Infrastruktura", "Integracje", "Parametry ekonomiczne", "Dostępność i sprzedaż", "Podsumowanie"];
const TYPES = ["Pływalnia", "Hala sportowa", "Stadion", "Lodowisko", "Boisko", "Kompleks rekreacyjny", "Inny"];
const MANAGERS = ["Anna Kowalczyk", "Paweł Nowak", "Krzysztof Zając", "Ewa Mazur", "Marek Wójcik", "Tomasz Lis"];
const EQ_CATS = ["Oświetlenie", "Ogrzewanie", "Wentylacja", "Klimatyzacja", "Woda", "Liczniki energii", "Pompy obiegowe", "Chłodnictwo", "Kontrola dostępu", "Inne urządzenia"];
/** liczba miejsc podglądu zdjęć (poprawka: prototyp pozwalał dodać 6 przy 4 miejscach) */
const PHOTO_SLOTS = 4;

type EconKey = "tariff" | "capKw" | "priceKwh" | "heatT" | "heatPrice" | "waterM3" | "budget" | "maint" | "staff";
const ECON: readonly (readonly [EconKey, string, string])[] = [
  ["tariff", "Grupa taryfowa energii elektrycznej", "np. C21, B21"],
  ["capKw", "Moc umowna", "kW"],
  ["priceKwh", "Cena energii z dystrybucją", "zł/kWh"],
  ["heatT", "Taryfa ciepła", "np. dostawca, grupa"],
  ["heatPrice", "Cena ciepła", "zł/GJ"],
  ["waterM3", "Woda i ścieki", "zł/m³"],
  ["budget", "Miesięczny budżet operacyjny", "zł/mies."],
  ["maint", "Koszty utrzymania (opcjonalnie)", "zł/mies."],
  ["staff", "Koszty personelu (opcjonalnie)", "zł/mies."],
];

const SEL_STYLE = "border-color:#EDEDEF;background:#1A1A1E";
const blank = (v: string) => !String(v).trim();

/** Pole tekstowe kreatora: .fld + etykieta .fl (stałe id jak w projekcie, z prefiksem). */
function TextF({ id, label, value, onChange, placeholder, mono, type, style }: { id: string; label: ReactNode; value: string; onChange: (v: string) => void; placeholder?: string; mono?: boolean; type?: string; style?: CSSProperties }) {
  return (
    <div className="fld" style={style}>
      <label className="fl" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={mono ? "in mono" : "in"}
        type={type}
        autoComplete={type === "password" ? "new-password" : "off"}
        placeholder={placeholder}
        value={value}
        onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
      />
    </div>
  );
}

function SelectF({ id, label, value, onChange, options, style }: { id: string; label: ReactNode; value: string; onChange: (v: string) => void; options: readonly (string | readonly [string, string])[]; style?: CSSProperties }) {
  return (
    <div className="fld" style={style}>
      <label className="fl" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="in" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => {
          const [v, l] = typeof o === "string" ? [o, o] : o;
          return (
            <option key={v} value={v}>
              {l}
            </option>
          );
        })}
      </select>
    </div>
  );
}

/** Wiersz przełącznika z ramką (krok 5). */
function ToggleRow({ label, aria, on, onChange }: { label: string; aria: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="row" style={sx("justify-content:space-between;border:1px solid #222226;border-radius:6px;padding:10px 12px")}>
      <span aria-hidden="true">{label}</span>
      <Toggle on={on} onChange={onChange} label={aria} />
    </div>
  );
}

export function WizardScreen() {
  const ctl = useControl();
  const { state, setWiz, wizTest, publishFac, flash, go } = ctl;
  const w = state.wiz;
  const set = <K extends keyof WizardState>(k: K) => (v: WizardState[K]) => setWiz({ [k]: v } as Partial<WizardState>);
  const headRef = useRef<HTMLHeadingElement>(null);

  // zmiana kroku: przewiń na górę i przenieś fokus na nagłówek (czytniki ekranu słyszą nowy krok)
  const stepRef = useRef(w.step);
  useEffect(() => {
    if (stepRef.current === w.step) return;
    stepRef.current = w.step;
    try {
      window.scrollTo(0, 0);
    } catch {
      /* brak okna */
    }
    headRef.current?.focus({ preventScroll: true });
  }, [w.step]);

  const goStep = (n: number) => setWiz({ step: Math.min(6, Math.max(1, n)) });
  const it = w.integ;
  const pts = wizardPoints(w).map(([id, l, u]) => ({ id, l, u, m: w.map[id] || autoMapPoint(l) }));
  const econ = ECON.map(([k, l, ph]) => ({ k, l, ph, v: w[k], unk: blank(w[k]) }));
  const miss: string[] = [];
  if (blank(w.name)) miss.push("Nazwa obiektu");
  if (!w.type) miss.push("Typ obiektu");
  if (blank(w.addr)) miss.push("Adres");
  if (!w.pinned) miss.push("Lokalizacja na mapie");
  if (!w.mgr) miss.push("Odpowiedzialny kierownik");
  if (!w.photos) miss.push("Zdjęcia");
  if (!w.skip && w.test !== "ok" && it !== "manual") miss.push("Test połączenia integracji");
  econ.slice(0, 7).forEach((e) => {
    if (e.unk) miss.push(e.l + " (wartość nieznana)");
  });
  if (w.sales && blank(w.pubHours)) miss.push("Godziny otwarcia dla mieszkańców");
  const infraSel = Object.keys(w.infra)
    .filter((k) => w.infra[k])
    .concat(w.custom);
  const nPts = (POINTS[it] ?? []).length;
  const intTxt = w.skip
    ? "Pominięto: obiekt będzie działał na danych ręcznych"
    : it === "manual"
      ? "Import ręczny danych"
      : w.test === "ok"
        ? "Połączono, wykryto " + pluralN(nPts, PL.punkt) + " danych, uprawnienia: " + (w.perm === "read" ? "tylko odczyt" : "sterowanie zatwierdzone")
        : "Nie przetestowano połączenia";
  const intS = w.test === "ok" || it === "manual" ? "color:#6FD3A6" : "color:#F0B45C";
  const isIP = it === "bacnet" || it === "modbus_tcp";

  const sum: [string, string][] = [
    ["Nazwa", w.name || "Nieuzupełniona"],
    ["Typ", w.type || "Nieuzupełniony"],
    ["Adres", w.addr || "Nieuzupełniony"],
    ["Lokalizacja", w.pinned ? w.lat + ", " + w.lng : "Nie wskazano"],
    ["Kierownik", w.mgr || "Nieprzypisany"],
    ["Infrastruktura", infraSel.length ? infraSel.join(", ") : "Brak"],
    ["Rekordy urządzeń", String(w.equip.length)],
    ["Integracja", intTxt],
    ["Dane historyczne", w.imported ? "Zaimportowano 24 mies." : "Brak"],
    ["Sprzedaż dla mieszkańców", w.sales ? "Włączona" : "Wyłączona"],
  ];

  return (
    <div style={sx("display:flex;flex-direction:column;gap:16px;max-width:1080px")}>
      <div style={sx("display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap")}>
        <div style={sx("display:flex;flex-direction:column;gap:3px;min-width:0")}>
          <div className="row" style={sx("gap:10px;flex-wrap:wrap")}>
            <h1 className="ttl" ref={headRef} tabIndex={-1} style={{ outline: "none" }}>
              {w.editing ? "Edycja obiektu: " + w.name : "Nowy obiekt"}
            </h1>
            <span className="tag tp">Dane demonstracyjne</span>
          </div>
          <p className="mut">{"Krok " + w.step + " z 6"} · możesz zapisać szkic na każdym etapie</p>
        </div>
        <div className="row" style={{ flexWrap: "wrap" }}>
          {w.saved && (
            <span className="dim" style={{ fontSize: 12 }} role="status">
              Szkic zapisany o {w.saved}
            </span>
          )}
          <Btn variant="ghost" onClick={() => go(href.facilities())}>
            Anuluj
          </Btn>
          <Btn onClick={() => publishFac(true)}>Zapisz szkic</Btn>
        </div>
      </div>


      <nav aria-label="Kroki kreatora" className="card" style={sx("display:flex;flex-wrap:wrap;padding:4px")}>
        {STEPS.map((l, i) => {
          const n = i + 1;
          const cur = w.step === n;
          return (
            <button
              key={l}
              type="button"
              className="nv"
              aria-current={cur ? "step" : undefined}
              onClick={() => goStep(n)}
              style={sx("width:auto;flex:1 1 150px;height:40px", cur ? "color:#EDEDEF" : "color:#8A8A93")}
            >
              <span
                className="mono"
                aria-hidden="true"
                style={sx(
                  // border rozbity na właściwości (React ostrzega przy mieszaniu skrótu z border-color między renderami)
                  "width:20px;height:20px;border-radius:50%;border-width:1px;border-style:solid;display:inline-flex;align-items:center;justify-content:center;font-size:10.5px;flex:none",
                  cur ? "background:#EDEDEF;color:#0A0A0B;border-color:#EDEDEF" : w.step > n ? "background:#232327;color:#EDEDEF;border-color:#3A3A40" : "background:transparent;color:#8A8A93;border-color:#3A3A40",
                )}
              >
                {n}
              </span>
              <span style={{ fontSize: 12.5 }}>
                <SrOnly>{`Krok ${n}: `}</SrOnly>
                {l}
              </span>
            </button>
          );
        })}
      </nav>

      {w.step === 1 && (
        <div style={sx("display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start")}>
          <div className="card" style={sx("flex:999 1 480px;padding:16px;display:flex;flex-direction:column;gap:14px")}>
            <TextF id="wz-wn" label="Nazwa obiektu" placeholder="np. Hala sportowa przy ul. …" value={w.name} onChange={set("name")} />
            <div className="fld" role="group" aria-labelledby="wz-type-l">
              <span className="fl" id="wz-type-l">
                Typ obiektu
              </span>
              <div style={sx("display:flex;flex-wrap:wrap;gap:6px")}>
                {TYPES.map((t) => (
                  <Opt key={t} on={w.type === t} onClick={() => setWiz({ type: t })}>
                    {t}
                  </Opt>
                ))}
              </div>
            </div>
            <TextF id="wz-wa" label="Adres" placeholder="Ulica, numer, kod pocztowy, Lublin" value={w.addr} onChange={set("addr")} />
            <div className="fld">
              <label className="fl" htmlFor="wz-wd">
                Opis
              </label>
              <textarea id="wz-wd" className="in" rows={3} placeholder="Krótki opis obiektu dla zespołu i mieszkańców" value={w.desc} onChange={(e) => setWiz({ desc: e.target.value })} />
            </div>
            <SelectF id="wz-wm" label="Odpowiedzialny kierownik" value={w.mgr} onChange={set("mgr")} options={[["", "Wybierz osobę…"], ...MANAGERS]} />
            <div className="fld" role="group" aria-labelledby="wz-ph-l">
              <span className="fl" id="wz-ph-l">
                Zdjęcia
              </span>
              <div style={sx("display:flex;gap:8px;flex-wrap:wrap")}>
                {Array.from({ length: PHOTO_SLOTS }, (_, i) => (
                  <div
                    key={i}
                    aria-hidden="true"
                    style={sx("width:96px;height:68px;border-radius:6px;border:1px dashed #2E2E33;display:flex;align-items:center;justify-content:center;font-size:11px;color:#8A8A93;background:#0D0D0F")}
                  >
                    {i < w.photos && <span style={{ color: "#C9C9CF" }}>Zdjęcie {i + 1}</span>}
                  </div>
                ))}
              </div>
              <div className="row">
                <Btn
                  size="sm"
                  disabledReason={w.photos >= PHOTO_SLOTS ? `Podgląd demonstracyjny mieści ${PHOTO_SLOTS} zdjęcia` : undefined}
                  onClick={() => setWiz({ photos: Math.min(PHOTO_SLOTS, w.photos + 1) })}
                >
                  Dodaj zdjęcie
                </Btn>
                <span className="dim" style={{ fontSize: 12 }} aria-live="polite">
                  {w.photos ? `${w.photos} ${plural(w.photos, ["zdjęcie dodane", "zdjęcia dodane", "zdjęć dodanych"])} (podgląd demonstracyjny)` : "Brak zdjęć"}
                </span>
              </div>
            </div>
          </div>
          <section className="card" aria-labelledby="wz-loc" style={sx("flex:1 1 320px;overflow:hidden")}>
            <div className="ch">
              <h2 className="ct" id="wz-loc">
                Lokalizacja na mapie
              </h2>
              {w.pinned && (
                <span className="mono dim" style={{ fontSize: 11.5 }}>
                  {w.lat}, {w.lng}
                </span>
              )}
            </div>
            <WizardMap pinned={w.pinned}>
              {!w.pinned && (
                <div style={sx("position:absolute;inset:0;display:flex;align-items:center;justify-content:center")}>
                  <Btn onClick={() => setWiz({ pinned: true, lat: "51,2338", lng: "22,5512" })}>Wskaż lokalizację z adresu</Btn>
                </div>
              )}
            </WizardMap>
          </section>
        </div>
      )}

      {w.step === 2 && (
        <div style={sx("display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start")}>
          <div className="card" style={sx("flex:999 1 480px;padding:16px;display:flex;flex-direction:column;gap:14px")}>
            <div style={sx("display:flex;flex-direction:column;gap:3px")}>
              <h2 className="ct" id="wz-infra-h">
                Istniejące systemy i infrastruktura
              </h2>
              <span className="mut" style={{ fontSize: 12 }}>
                Zaznacz to, co już działa w obiekcie. SPORTGRID najpierw integruje istniejące urządzenia; nowe czujniki nie są wymagane.
              </span>
            </div>
            <div role="group" aria-labelledby="wz-infra-h" style={sx("display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:6px")}>
              {Object.keys(w.infra).map((k) => (
                <CheckTile key={k} on={w.infra[k]} onChange={(v) => setWiz({ infra: { ...w.infra, [k]: v } })}>
                  {k}
                </CheckTile>
              ))}
            </div>
            <div className="fld">
              <span className="fl">Własne kategorie</span>
              {w.custom.length > 0 && (
                <div className="row" style={{ flexWrap: "wrap" }}>
                  {w.custom.map((c, i) => (
                    <span key={c + i} className="chip">
                      {c}{" "}
                      <button
                        type="button"
                        className="btn bg bsm"
                        style={sx("height:16px;padding:0 2px")}
                        aria-label={`Usuń kategorię ${c}`}
                        onClick={() => setWiz({ custom: w.custom.filter((x) => x !== c) })}
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (blank(w.newCat)) return;
                  setWiz({ custom: w.custom.concat([w.newCat.trim()]), newCat: "" });
                }}
              >
                <SrOnly as="label" htmlFor="wz-wnc">
                  Nowa kategoria
                </SrOnly>
                <input id="wz-wnc" className="in" style={{ maxWidth: 280 }} placeholder="np. Podgrzewanie murawy" value={w.newCat} onChange={(e) => setWiz({ newCat: e.target.value })} />
                <Btn type="submit">Dodaj kategorię</Btn>
              </form>
            </div>
          </div>
          <section className="card" aria-labelledby="wz-eq-h" style={sx("flex:1 1 360px")}>
            <div className="ch">
              <h2 className="ct" id="wz-eq-h">
                Rekordy urządzeń
              </h2>
              <span className="dim" style={{ fontSize: 12 }}>
                opcjonalnie
              </span>
            </div>
            <form
              style={sx("padding:12px 14px;display:flex;flex-direction:column;gap:8px;border-bottom:1px solid #222226")}
              onSubmit={(e) => {
                e.preventDefault();
                if (blank(w.eqName)) return;
                setWiz({ equip: w.equip.concat([{ n: w.eqName.trim(), c: w.eqCat, kw: w.eqKw.trim() }]), eqName: "", eqKw: "" });
              }}
            >
              <TextF id="wz-wen" label="Nazwa urządzenia" placeholder="np. Centrala AHU-1" value={w.eqName} onChange={set("eqName")} />
              <div className="row" style={sx("align-items:flex-end")}>
                <SelectF id="wz-wec" label="Kategoria" value={w.eqCat} onChange={set("eqCat")} options={EQ_CATS} style={{ flex: 1 }} />
                <TextF id="wz-wek" label="Moc, kW" placeholder="nieznana" value={w.eqKw} onChange={set("eqKw")} style={{ width: 100 }} />
              </div>
              <Btn type="submit" style={{ alignSelf: "flex-start" }}>
                Dodaj urządzenie
              </Btn>
            </form>
            {w.equip.map((e, i) => (
              <div key={i} className="row" style={sx("padding:8px 14px;border-bottom:1px solid #1A1A1E;justify-content:space-between")}>
                <span style={sx("display:flex;flex-direction:column")}>
                  <span>{e.n}</span>
                  <span className="dim" style={{ fontSize: 11.5 }}>
                    {e.c} · moc {e.kw ? e.kw + NBSP + "kW" : "nieznana"}
                  </span>
                </span>
                <Btn variant="ghost" size="sm" aria-label={`Usuń ${e.n}`} onClick={() => setWiz({ equip: w.equip.filter((_, j) => j !== i) })}>
                  Usuń
                </Btn>
              </div>
            ))}
            {w.equip.length === 0 && <div style={sx("padding:14px;color:#8A8A93;font-size:12px")}>Brak rekordów. Urządzenia mogą zostać wykryte automatycznie w kroku Integracje.</div>}
          </section>
        </div>
      )}

      {w.step === 3 && (
        <div style={sx("display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start")}>
          <div className="card" style={sx("flex:999 1 520px;padding:16px;display:flex;flex-direction:column;gap:16px;min-width:0")}>
            <div className="fld" role="group" aria-labelledby="wz-proto-l">
              <span className="fl" id="wz-proto-l">
                Sposób połączenia
              </span>
              <div style={sx("display:flex;flex-wrap:wrap;gap:6px")}>
                {PROTOCOLS.map(([k, l]) => (
                  <Opt
                    key={k}
                    on={w.integ === k}
                    onClick={() => setWiz({ integ: k, port: ({ bacnet: "47808", modbus_tcp: "502" } as Record<string, string>)[k] || "", test: "idle", map: {}, skip: false })}
                  >
                    {l}
                  </Opt>
                ))}
              </div>
            </div>

            {isIP && (
              <div className="g3">
                <TextF id="wz-wip" mono label="Adres IP sterownika lub bramki" placeholder="10.20.4.15" value={w.ip} onChange={set("ip")} />
                <TextF id="wz-wpo" mono label="Port" value={w.port} onChange={set("port")} />
                <TextF id="wz-wdi" mono label={it === "bacnet" ? "Device Instance" : "Unit ID"} placeholder="np. 1201" value={w.devId} onChange={set("devId")} />
              </div>
            )}
            {it === "modbus_rtu" && (
              <div className="g3">
                <TextF id="wz-wse" mono label="Port szeregowy (przez bramkę)" value={w.serial} onChange={set("serial")} />
                <SelectF id="wz-wba" label="Prędkość" value={w.baud} onChange={set("baud")} options={["9600", "19200", "38400", "115200"]} />
                <SelectF
                  id="wz-wpa"
                  label="Parzystość"
                  value={w.parity}
                  onChange={set("parity")}
                  options={[
                    ["N", "Brak (8N1)"],
                    ["E", "Parzysta (8E1)"],
                    ["O", "Nieparzysta (8O1)"],
                  ]}
                />
                <TextF id="wz-wsl" mono label="Adres urządzenia (slave)" value={w.slave} onChange={set("slave")} />
              </div>
            )}
            {it === "mqtt" && (
              <div className="g2">
                <TextF id="wz-wbr" mono label="Adres brokera" placeholder="mqtts://broker.mosir.local:8883" value={w.broker} onChange={set("broker")} />
                <TextF id="wz-wto" mono label="Temat (topic)" placeholder="mosir/obiekt/#" value={w.topic} onChange={set("topic")} />
                <TextF id="wz-wci" mono label="Identyfikator klienta" placeholder="sportgrid-01" value={w.devId} onChange={set("devId")} />
              </div>
            )}
            {it === "http" && (
              <div className="g2">
                <TextF id="wz-wep" mono label="Adres API (endpoint)" placeholder="https://api.dostawca.pl/v2" value={w.endpoint} onChange={set("endpoint")} />
                <TextF id="wz-wsi" mono label="Identyfikator systemu" placeholder="np. site-0412" value={w.devId} onChange={set("devId")} />
              </div>
            )}
            {it === "esp32" && (
              <>
                <div className="g2">
                  <TextF id="wz-wgw" mono label="Identyfikator bramki ESP32" placeholder="GW-XX-01" value={w.gw} onChange={set("gw")} />
                  <TextF id="wz-wpc" mono label="Kod parowania (z naklejki)" placeholder="6 znaków" value={w.pair} onChange={set("pair")} />
                </div>
                <p className="dim" style={{ fontSize: 12 }}>
                  Bramkę ESP32 stosujemy tylko tam, gdzie brak istniejącej automatyki do integracji. Fizyczne ESP32 rejestrujesz w{" "}
                  <BtnLink href={href.registerEsp32()} size="sm">
                    Rejestracja ESP32
                  </BtnLink>
                </p>
              </>
            )}
            {it === "manual" && (
              <div style={sx("border:1px dashed #2E2E33;border-radius:8px;padding:20px;display:flex;flex-direction:column;gap:8px;align-items:flex-start")}>
                <span className="ct">Import danych z pliku</span>
                <span className="mut" style={{ fontSize: 12 }}>
                  CSV lub XLSX: odczyty liczników, faktury, harmonogramy. Dane będą oznaczone jako importowane, bez sterowania.
                </span>
                <div className="row" style={{ flexWrap: "wrap" }}>
                  <Btn disabledReason="Import plików nie jest dostępny w wersji demonstracyjnej">Wybierz plik</Btn>
                  <button type="button" className="lnk" aria-disabled="true" title="Szablon CSV nie jest dostępny w wersji demonstracyjnej" style={{ cursor: "not-allowed", opacity: 0.6 }}>
                    Pobierz szablon CSV
                  </button>
                </div>
              </div>
            )}

            {it !== "manual" && (
              <>
                <div className="g2">
                  <SelectF
                    id="wz-wau"
                    label="Uwierzytelnianie"
                    value={w.auth}
                    onChange={set("auth")}
                    options={[
                      ["none", "Sieć izolowana (VLAN), bez poświadczeń"],
                      ["cert", "Certyfikat TLS / BACnet/SC"],
                      ["token", "Token API"],
                      ["user", "Użytkownik i hasło"],
                      ["vpn", "Tunel VPN do bramki"],
                    ]}
                  />
                  {w.auth === "user" && <TextF id="wz-wus" label="Użytkownik" placeholder="np. sportgrid-ro" value={w.user} onChange={set("user")} />}
                  <TextF id="wz-wsc" type="password" label="Sekret lub hasło" placeholder="przechowywany w sejfie, niewidoczny po zapisie" value={w.secret} onChange={set("secret")} />
                </div>
                <div className="fld" role="group" aria-labelledby="wz-perm-l">
                  <span className="fl" id="wz-perm-l">
                    Uprawnienia integracji
                  </span>
                  <div className="g2">
                    {(
                      [
                        ["read", "Tylko odczyt", "Monitoring, analiza, alerty. Bez poleceń."],
                        ["control", "Sterowanie zatwierdzone", "Tylko urządzenia niekrytyczne, z listy zatwierdzonej przez kierownika."],
                      ] as const
                    ).map(([k, t, d]) => (
                      <button
                        key={k}
                        type="button"
                        className="opt"
                        aria-pressed={w.perm === k}
                        onClick={() => setWiz({ perm: k })}
                        style={sx("flex-direction:column;align-items:flex-start;gap:2px", w.perm === k && SEL_STYLE)}
                      >
                        <span style={{ color: "#EDEDEF" }}>{t}</span>
                        <span style={sx("font-size:11.5px;font-weight:400")}>{d}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="row" style={sx("gap:12px;flex-wrap:wrap;padding-top:4px;border-top:1px solid #1C1C20")}>
                  <Btn variant="primary" onClick={wizTest} disabledReason={w.test === "running" ? "Test połączenia w toku" : undefined}>
                    Testuj połączenie
                  </Btn>
                  <span aria-live="polite" role="status">
                    {w.test === "running" && <span style={sx("color:#F0B45C;font-size:12.5px")}>Łączenie i wykrywanie punktów danych…</span>}
                    {w.test === "ok" && <span style={sx("color:#6FD3A6;font-size:12.5px")}>Połączono. Wykryto {pluralN(pts.length, PL.punkt)} danych (symulacja).</span>}
                  </span>
                  {w.test === "fail" && (
                    <span role="alert" style={sx("color:#F58A8A;font-size:12.5px")}>
                      {isIP ? "Brak odpowiedzi: uzupełnij adres IP urządzenia lub bramki." : "Brak odpowiedzi: uzupełnij adres lub identyfikator."}
                    </span>
                  )}
                </div>
              </>
            )}

            {w.test === "ok" && (
              <section className="card" aria-labelledby="wz-pts-h" style={sx("background:#0D0D0F")}>
                <div className="ch">
                  <h3 className="ct" id="wz-pts-h">
                    Wykryte punkty danych i mapowanie
                  </h3>
                  <span className="dim" style={{ fontSize: 12 }}>
                    Przypisz punkty do infrastruktury obiektu
                  </span>
                </div>
                <TableScroll minWidth={560} label="Wykryte punkty danych">
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: "18%" }}>
                        Punkt
                      </th>
                      <th scope="col" style={{ width: "40%" }}>
                        Opis
                      </th>
                      <th scope="col" style={{ width: "12%" }}>
                        Jednostka
                      </th>
                      <th scope="col" style={{ width: "30%" }}>
                        Mapuj na
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pts.map((p) => (
                      <tr key={p.id}>
                        <th scope="row" className="mono" style={sx("text-align:left;font-weight:500;padding:8px 12px;border-bottom:1px solid #1A1A1E")}>
                          {p.id}
                        </th>
                        <td>{p.l}</td>
                        <td className="mono dim">{p.u}</td>
                        <td>
                          <select className="in" style={{ height: 26 }} aria-label={`Mapowanie punktu ${p.id}`} value={p.m} onChange={(e) => setWiz({ map: { ...w.map, [p.id]: e.target.value } })}>
                            {MAPOPTS.map((o) => (
                              <option key={o}>{o}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </TableScroll>
              </section>
            )}
          </div>
          <aside className="card" aria-labelledby="wz-first-h" style={sx("flex:1 1 300px;padding:16px;display:flex;flex-direction:column;gap:10px")}>
            <h2 className="ct" id="wz-first-h">
              Najpierw istniejąca infrastruktura
            </h2>
            <p className="mut" style={{ fontSize: 12.5 }}>
              Łączymy się z BMS, licznikami i sterownikami, które obiekt już ma. Nowy sprzęt rekomendujemy dopiero, gdy brakuje danych do konkretnej oszczędności.
            </p>
            <p className="mut" style={{ fontSize: 12.5 }}>
              Urządzenia bezpieczeństwa i krytyczne dla pracy obiektu są zawsze tylko do odczytu.
            </p>
            <div aria-hidden="true" style={sx("height:1px;background:#222226;margin:4px 0")} />
            <span className="fl">Nie masz teraz danych dostępowych?</span>
            <Btn style={{ alignSelf: "flex-start" }} onClick={() => setWiz({ skip: true, step: 4 })}>
              Pomiń integrację na razie
            </Btn>
          </aside>
        </div>
      )}

      {w.step === 4 && (
        <div style={sx("display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start")}>
          <div className="card" style={sx("flex:999 1 520px;padding:16px;display:flex;flex-direction:column;gap:14px")}>
            <div style={sx("display:flex;flex-direction:column;gap:3px")}>
              <h2 className="ct">Parametry ekonomiczne</h2>
              <span className="mut" style={{ fontSize: 12 }}>
                Puste pole oznacza wartość nieznaną. System nie zastępuje jej zerem i nie liczy na jej podstawie oszczędności.
              </span>
            </div>
            <div className="g2">
              {econ.map((e) => (
                <div key={e.k} className="fld">
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <label className="fl" htmlFor={"ec-" + e.k}>
                      {e.l}
                    </label>
                    {e.unk && <span className="tag te">Nieznane</span>}
                  </div>
                  <input id={"ec-" + e.k} className="in mono" placeholder={e.ph} value={e.v} autoComplete="off" onChange={(ev) => setWiz({ [e.k]: ev.target.value } as Partial<WizardState>)} />
                </div>
              ))}
            </div>
          </div>
          <aside className="card" style={sx("flex:1 1 300px;padding:16px;display:flex;flex-direction:column;gap:10px")}>
            <h2 className="ct">Dane historyczne</h2>
            <p className="mut" style={{ fontSize: 12.5 }}>
              Import faktur i odczytów z 12–24 mies. pozwala zbudować linię bazową, wobec której mierzymy oszczędności.
            </p>
            {!w.imported ? (
              <Btn
                style={{ alignSelf: "flex-start" }}
                onClick={() => {
                  setWiz({ imported: true });
                  flash("Zaimportowano 24 mies. danych (plik demonstracyjny)");
                }}
              >
                Importuj dane (CSV, XLSX)
              </Btn>
            ) : (
              <div style={sx("border:1px solid rgba(70,194,142,.3);border-radius:6px;padding:10px;font-size:12.5px;color:#C9C9CF")}>
                Zaimportowano 24 miesiące: 2 916 wierszy, faktury energii, ciepła i wody. <span className="tag tp">Plik demo</span>
              </div>
            )}
          </aside>
        </div>
      )}

      {w.step === 5 && (
        <div className="card" style={sx("padding:16px;display:flex;flex-direction:column;gap:16px")}>
          <div className="row" style={sx("justify-content:space-between;gap:16px;flex-wrap:wrap")}>
            <div style={sx("display:flex;flex-direction:column;gap:3px")}>
              <h2 className="ct">Udostępnianie mieszkańcom</h2>
              <span className="mut" style={{ fontSize: 12 }}>
                Opcjonalne. Obiekt pojawi się w aplikacji mieszkańca dopiero po publikacji.
              </span>
            </div>
            <Toggle on={w.sales} onChange={(v) => setWiz({ sales: v })} label="Włącz sprzedaż dla mieszkańców" />
          </div>
          {w.sales ? (
            <div style={sx("display:flex;flex-direction:column;gap:14px")}>
              <div className="g3">
                <TextF id="wz-wph" mono label="Publiczne godziny otwarcia" placeholder="np. 06:00–22:00" value={w.pubHours} onChange={set("pubHours")} />
                <TextF id="wz-wmo" mono label="Maksymalne obłożenie" placeholder="osób" value={w.maxOcc} onChange={set("maxOcc")} />
                <TextF id="wz-wtp" mono label="Cena biletu" placeholder="zł / os." value={w.ticketPrice} onChange={set("ticketPrice")} />
                <TextF id="wz-wrp" mono label="Cena rezerwacji na wyłączność" placeholder="zł / h" value={w.resPrice} onChange={set("resPrice")} />
              </div>
              <div className="g2">
                <ToggleRow label="Bilety indywidualne" aria="Bilety indywidualne" on={w.tickets} onChange={(v) => setWiz({ tickets: v })} />
                <ToggleRow label="Rezerwacje na wyłączność" aria="Rezerwacje na wyłączność" on={w.excl} onChange={(v) => setWiz({ excl: v })} />
                <ToggleRow label="Weryfikacja wejścia kodem QR" aria="Weryfikacja wejścia kodem QR" on={w.qr} onChange={(v) => setWiz({ qr: v })} />
                <ToggleRow label="Wejście elektroniczne (furtka)" aria="Wejście elektroniczne (furtka)" on={w.eacc} onChange={(v) => setWiz({ eacc: v })} />
              </div>
              <div className="fld" role="group" aria-labelledby="wz-amen-l">
                <span className="fl" id="wz-amen-l">
                  Szatnie i udogodnienia
                </span>
                <div style={sx("display:flex;flex-wrap:wrap;gap:6px")}>
                  {Object.keys(w.amen).map((k) => (
                    <CheckTile key={k} on={w.amen[k]} onChange={(v) => setWiz({ amen: { ...w.amen, [k]: v } })}>
                      {k}
                    </CheckTile>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <p className="dim" style={{ fontSize: 12.5 }}>
              Sprzedaż wyłączona. Obiekt będzie widoczny wyłącznie w panelu MOSiR.
            </p>
          )}
        </div>
      )}

      {w.step === 6 && (
        <div style={sx("display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start")}>
          <section className="card" aria-labelledby="wz-sum-h" style={sx("flex:999 1 520px")}>
            <div className="ch">
              <h2 className="ct" id="wz-sum-h">
                Podsumowanie konfiguracji
              </h2>
            </div>
            <div style={sx("padding:4px 14px 8px")}>
              {sum.map(([l, v]) => (
                <div key={l} className="kvl">
                  <span className="mut">{l}</span>
                  <span style={sx("text-align:right;max-width:60%")}>{v}</span>
                </div>
              ))}
            </div>
            <div className="ch" style={sx("border-top:1px solid #222226")}>
              <h2 className="ct">Parametry ekonomiczne</h2>
            </div>
            <div style={sx("padding:4px 14px 8px")}>
              {econ.map((e) => (
                <div key={e.k} className="kvl">
                  <span className="mut">{e.l}</span>
                  <span className="mono" style={sx(e.unk ? "color:#F0B45C" : "color:#EDEDEF")}>
                    {e.unk ? "Nieznane" : e.v + " " + (e.ph.indexOf("np.") === 0 ? "" : e.ph)}
                  </span>
                </div>
              ))}
            </div>
          </section>
          <div style={sx("flex:1 1 320px;display:flex;flex-direction:column;gap:16px;min-width:0")}>
            <div className="card" style={sx("padding:14px;display:flex;flex-direction:column;gap:6px")}>
              <span className="lbl">Status integracji</span>
              <span style={sx("font-size:13px", intS)}>{intTxt}</span>
            </div>
            <section className="card" aria-labelledby="wz-miss-h">
              <div className="ch">
                <h2 className="ct" id="wz-miss-h">
                  Brakujące informacje
                </h2>
                <span className="cnt">{miss.length}</span>
              </div>
              {miss.length > 0 ? (
                <ul style={sx("list-style:none;margin:0;padding:0")}>
                  {miss.map((m) => (
                    <li key={m} className="row" style={sx("padding:7px 14px;border-bottom:1px solid #1A1A1E;font-size:12.5px")}>
                      <span className="dot" aria-hidden="true" style={{ background: "#E8A33D" }} />
                      {m}
                    </li>
                  ))}
                </ul>
              ) : (
                <div style={sx("padding:14px;color:#6FD3A6")}>Konfiguracja kompletna</div>
              )}
              <div style={sx("padding:12px 14px;font-size:12px;color:#8A8A93")}>Obiekt można opublikować z brakami; pojawi się ze statusem „W konfiguracji”.</div>
            </section>
            <div className="card" style={sx("padding:14px;display:flex;flex-direction:column;gap:8px")}>
              <Btn variant="primary" style={{ height: 34 }} onClick={() => publishFac(false)}>
                {w.editing ? "Zapisz zmiany obiektu" : "Opublikuj obiekt w panelu MOSiR"}
              </Btn>
              <Btn style={{ height: 34 }} onClick={() => publishFac(true)}>
                Zapisz jako szkic
              </Btn>
            </div>
          </div>
        </div>
      )}

      <div className="row" style={sx("justify-content:space-between;border-top:1px solid #1C1C20;padding-top:14px")}>
        {w.step > 1 ? <Btn onClick={() => goStep(w.step - 1)}>← Wstecz</Btn> : <span />}
        <span />
        {w.step < 6 && (
          <Btn variant="primary" onClick={() => goStep(w.step + 1)}>
            Dalej →
          </Btn>
        )}
      </div>
      <p className="dim" style={{ fontSize: 12 }}>
        Kreator demonstracyjny (zapis tylko w tej sesji przeglądarki). Obiekt w systemie rezerwacji dodasz w{" "}
        <BtnLink href={href.pilotWizard()} size="sm" style={{ marginLeft: 4 }}>
          Dodaj obiekt pilotażowy
        </BtnLink>
      </p>
      <LiveRegion>{`Krok ${w.step} z 6: ${STEPS[w.step - 1]}`}</LiveRegion>
    </div>
  );
}
