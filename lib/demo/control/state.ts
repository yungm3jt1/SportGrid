// DEMO: stan i czyste przekształcenia SPORTGRID CONTROL (logika class Component z prototypu, bez Reacta).
// Komponent ControlProvider (components/control-ui/ControlStore.tsx) trzyma ten stan i dokłada timery/nawigację.
import { ACTS, POINTS, ST, STORD, TPL, WHENS, WIZARD_DEFAULTS, type TplKey } from "./constants";
import { AHIST, ALERTS, AUTOS, DEVICES, FACILITIES, LEDGER, LOG, OPPS, TICKETS } from "./data";
import { N, P, PL, ZL, dotS, facName, pluralN, pw } from "./format";
import type {
  Alert,
  AutoDraft,
  AutoEstimate,
  AutoHistRow,
  Automation,
  DevOverride,
  Device,
  DeviceEff,
  FacStatus,
  Facility,
  LedgerRow,
  LogEntry,
  Opp,
  RoiInputs,
  Ticket,
  WizardState,
} from "./types";

// ── Stan ─────────────────────────────────────────────────────────────────────

/** Stan widoków współdzielony między ekranami (w prototypie: globalny state komponentu). */
export interface ControlUi {
  /** zaznaczony obiekt na mapie (cc + Obiekty/mapa); "" = brak panelu */
  mapSel: string;
  /** globalna wyszukiwarka w pasku górnym */
  gq: string;
  /** panel powiadomień otwarty */
  notif: boolean;
  // Centrum dowodzenia: tabela obiektów
  tq: string;
  tSt: "all" | FacStatus;
  sortK: "name" | "type" | "st" | "occN" | "kwN" | "costN" | "devN" | "alerts";
  sortDir: 1 | -1;
  chart: "power" | "cost";
  // Obiekty
  fq: string;
  fType: string;
  fView: "list" | "map";
  // Urządzenia
  dq: string;
  dFac: string;
  dCat: string;
  modeOpen: boolean;
  schedOpen: boolean;
  schedFrom: string;
  schedTo: string;
  // Automatyzacje
  autoSel: string;
  /** test reguły w kreatorze */
  test: "" | "running" | "done";
  // Alerty
  alertSel: string;
  aSev: "all" | "crit" | "warn" | "info";
  aOpen: boolean;
  // Optymalizacja
  oppSel: string;
  oppSort: "impact" | "effort" | "conf";
  // Finanse
  finTab: "overview" | "ledger" | "roi" | "compare";
  lType: "all" | LedgerRow["type"];
  // Przeglądy
  mView: "list" | "cal";
}

export interface ControlState extends ControlUi {
  /** nadpisania urządzeń + przebieg polecenia */
  dev: Record<string, DevOverride>;
  log: LogEntry[];
  /** demo „money moment”: OSW-HG-01 wyłączone i potwierdzone pomiarem */
  avoided: boolean;
  autos: Automation[];
  ahist: Record<string, AutoHistRow[]>;
  draft: AutoDraft | null;
  alerts: Alert[];
  tickets: Ticket[];
  opps: Opp[];
  ledger: LedgerRow[];
  roi: RoiInputs;
  wiz: WizardState;
  /** obiekty dodane kreatorem (status setup) */
  extra: Facility[];
  /** poprawka: edycja obiektu z kreatora nadpisuje pola zamiast tworzyć duplikat */
  facEdits: Record<string, Partial<Facility>>;
  toast: string;
}

export const ROI_DEFAULTS: RoiInputs = { fac: "7", integ: "78000", kwh: "602500", price: "0,92", media: "317200", red: "3", opex: "3800", rev: "9500" };

export const blankWizard = (patch: Partial<WizardState> = {}): WizardState => ({
  ...structuredClone(WIZARD_DEFAULTS),
  ...patch,
});

export function initialControlState(): ControlState {
  return {
    mapSel: "globus",
    gq: "",
    notif: false,
    tq: "",
    tSt: "all",
    sortK: "st",
    sortDir: 1,
    chart: "power",
    fq: "",
    fType: "all",
    fView: "list",
    dq: "",
    dFac: "all",
    dCat: "all",
    modeOpen: false,
    schedOpen: false,
    schedFrom: "07:00",
    schedTo: "22:30",
    autoSel: "R1",
    test: "",
    alertSel: "A3",
    aSev: "all",
    aOpen: true,
    oppSel: "o1",
    oppSort: "impact",
    finTab: "overview",
    lType: "all",
    mView: "list",
    dev: {},
    log: LOG.map((l) => ({ ...l })),
    avoided: false,
    autos: AUTOS.map((a) => ({ ...a })),
    ahist: Object.fromEntries(Object.entries(AHIST).map(([k, v]) => [k, v.map((r) => [...r] as AutoHistRow)])),
    draft: null,
    alerts: ALERTS.map((a) => ({ ...a })),
    tickets: TICKETS.map((t) => ({ ...t })),
    opps: OPPS.map((o) => ({ ...o })),
    ledger: LEDGER.map((l) => ({ ...l })),
    roi: { ...ROI_DEFAULTS },
    wiz: blankWizard(),
    extra: [],
    facEdits: {},
    toast: "",
  };
}

// ── Wykresy Centrum dowodzenia (stałe serie demo, constructor prototypu) ────

const tw: number[] = [];
const lw: number[] = [];
for (let i = 0; i <= 72; i++) {
  lw.push(pw(i / 3) * 1.068);
  if (i <= 65) tw.push(pw(i / 3));
}
const cd: number[] = [];
const cl: number[] = [];
for (let j = 0; j < 30; j++) {
  const v = 17900 + 1400 * Math.sin((j / 7) * 2 * Math.PI + 1) + j * 25;
  cd.push(v);
  cl.push(v * 1.081 + 300 * Math.sin(j * 1.3));
}
/** DEMO: tw = moc dziś do 21:40 (66 pkt), lw = tydzień temu (73 pkt), cd/cl = koszt 30 dni / rok temu. */
export const CH = { tw, lw, cd, cl } as const;

// ── Selektory ────────────────────────────────────────────────────────────────

export const isOpenAlert = (a: Alert) => a.st !== "Rozwiązany";
export const IN_FLIGHT: readonly string[] = ["requested", "pending", "ack", "approval"];
export const OPP_DONE: readonly string[] = ["Wdrożona", "Odrzucona"];
export const OPP_OPEN_BADGE: readonly string[] = ["Nowa", "Do analizy", "Zatwierdzona"];

/** Obiekty bazowe z nałożoną edycją + dodane kreatorem. */
export function allFacilities(s: Pick<ControlState, "extra" | "facEdits">): Facility[] {
  return FACILITIES.map((f) => (s.facEdits[f.id] ? { ...f, ...s.facEdits[f.id] } : f)).concat(s.extra);
}

/** Urządzenie z nadpisaniami (eff() w prototypie). */
export function effDevice(d: Device, o: DevOverride | undefined): DeviceEff {
  const c = o ?? {};
  return { ...d, base: d, st: c.st || d.st, kw: c.kw !== undefined ? c.kw : d.kw, mode: c.mode || d.mode, sched: c.sched || d.sched, cmd: c };
}

export function effDevices(s: Pick<ControlState, "dev">): DeviceEff[] {
  return DEVICES.map((d) => effDevice(d, s.dev[d.id]));
}

/** Wiersz obiektu z wartościami pochodnymi (facs w renderVals prototypu, bez stylu zaznaczenia). */
export interface FacView {
  id: string;
  name: string;
  type: string;
  addr: string;
  st: FacStatus;
  stL: string;
  stC: string;
  /** styl kropki statusu (string CSS → sx()) */
  dot: string;
  occ: number | null;
  occN: number;
  occTxt: string;
  occPct: number | null;
  occPctTxt: string;
  kw: number | null;
  kwN: number;
  kwTxt: string;
  costN: number;
  costTxt: string;
  eTxt: string;
  wTxt: string;
  devTxt: string;
  devN: number;
  devOff: number;
  /** liczba otwartych alertów */
  alerts: number;
  alertsStyle: string;
  mgr: string;
  hours: string;
  sys: string;
  area: string;
  capTxt: string;
  /** aktywne automatyzacje obiektu */
  autos: number;
  /** styl znacznika mapy bez obrysu zaznaczenia (string CSS) */
  mk: string;
  /** styl pozycji etykiety znacznika (string CSS) */
  lbS: string;
  raw: Facility;
}

export function facilityViews(s: ControlState, devs: DeviceEff[] = effDevices(s)): FacView[] {
  const openA = s.alerts.filter(isOpenAlert);
  return allFacilities(s).map((f) => {
    let st = f.status;
    if (f.id === "globus" && s.avoided) st = "ok";
    let dk = 0;
    devs.forEach((d) => {
      if (d.fac === f.id && d.kw != null && d.base.kw != null) dk += d.kw - d.base.kw;
    });
    const kw = f.kw == null ? null : Math.round((f.kw + dk) * 10) / 10;
    const na = openA.filter((a) => a.fac === f.id).length;
    const occPct = f.occ != null && f.cap ? Math.round((f.occ / f.cap) * 100) : null;
    let mk = "left:" + f.x + "%;top:" + f.y + "%;";
    if (st === "closed") mk += "width:12px;height:12px;border-radius:2px;background:#0A0A0B;border:2px solid #8A8A93;";
    else if (st === "offline" || st === "setup") mk += "width:14px;height:14px;border-radius:50%;background:#0A0A0B;border:2px dashed #B4B4BC;";
    else if (st === "crit") mk += "width:16px;height:16px;border-radius:50%;background:#F06363;border:2px solid #0A0A0B;box-shadow:0 0 0 5px rgba(240,99,99,.22);";
    else mk += "width:14px;height:14px;border-radius:50%;background:" + ST[st][1] + ";border:2px solid #0A0A0B;";
    const ac = f.id === "bys" ? 0 : s.autos.filter((a) => a.fac === f.id && a.on).length;
    return {
      id: f.id,
      name: f.name,
      type: f.type,
      addr: f.addr,
      st,
      stL: ST[st][0],
      stC: ST[st][1],
      dot: dotS(st),
      occ: f.occ,
      occN: f.occ == null ? -1 : f.occ,
      occTxt: f.occ == null ? "brak danych" : N(f.occ) + " / " + N(f.cap),
      occPct,
      occPctTxt: occPct == null ? "" : occPct + " %",
      kw,
      kwN: kw == null ? -1 : kw,
      kwTxt: kw == null ? "brak danych" : N(kw, 1) + " kW",
      costN: f.opToday == null ? -1 : f.opToday,
      costTxt: ZL(f.opToday),
      eTxt: ZL(f.eToday),
      wTxt: ZL(f.wToday),
      devTxt: f.dOn + " / " + f.dAll,
      devN: f.dOn,
      devOff: f.dAll - f.dOn,
      alerts: na,
      alertsStyle: na ? "color:#EDEDEF;font-weight:600" : "color:#85858E",
      mgr: f.mgr,
      hours: f.hours,
      sys: f.sys,
      area: f.area,
      capTxt: f.cap ? N(f.cap) + " osób" : "Nieuzupełnione",
      autos: ac,
      mk,
      lbS: (f.lb === "l" ? "right:" + (100 - f.x) + "%;margin-right:13px;" : "left:" + f.x + "%;margin-left:13px;") + "top:" + f.y + "%",
      raw: f,
    };
  });
}

/** Sumy rejestru oszczędności i rekomendacji (KPI cc/finanse/optymalizacja). */
export function ledgerSums(s: Pick<ControlState, "ledger" | "opps">) {
  const sumT = (t: LedgerRow["type"]) => s.ledger.filter((l) => l.type === t).reduce((a, l) => a + l.amt, 0);
  const meas = sumT("meas");
  const est = sumT("est");
  const rev = sumT("rev");
  const fcst = sumT("fcst");
  const inv = sumT("inv");
  const active = s.opps.filter((o) => !OPP_DONE.includes(o.st));
  const futSave = active.filter((o) => o.kind === "save").reduce((a, o) => a + o.benN, 0);
  const futRev = active.filter((o) => o.kind === "rev").reduce((a, o) => a + o.benN, 0);
  return { meas, est, rev, fcst, inv, futSave, futRev, activeOpps: active.length, roiM: ((meas + rev) / inv) * 100, roiF: ((meas + rev + fcst) / inv) * 100 };
}

/** Wartości pochodne rekomendacji (oppRows w prototypie, bez handlerów). */
export function oppView(o: Opp, fname: (id: string) => string) {
  const done = OPP_DONE.includes(o.st);
  const stS =
    o.st === "Wdrożona"
      ? "color:#46C28E;border-color:rgba(70,194,142,.35)"
      : o.st === "W trakcie wdrożenia"
        ? "color:#E8A33D;border-color:rgba(232,163,61,.35)"
        : o.st === "Odrzucona"
          ? "color:#8A8A93"
          : "";
  const annual = o.kind === "once" ? o.benN : o.benN * 12;
  return {
    ...o,
    facName: fname(o.fac),
    benTxt: o.ben,
    stS,
    isDone: done,
    annual,
    annualTxt: ZL(annual) + (o.kind === "once" ? " jednorazowo" : " rocznie"),
    confTxt: o.conf + " %",
    kindL: o.kind === "rev" ? "Przychód" : o.kind === "once" ? "Jednorazowo" : "Oszczędność",
    hasDev: !!o.dev,
  };
}
export type OppView = ReturnType<typeof oppView>;

/** Kolejność „Szanse finansowe” w cc: bez odrzuconych, malejąco po korzyści mies., o1 przypięta, 5 pierwszych. */
export function ccOpps(opps: Opp[]): Opp[] {
  const m = (o: Opp) => (o.kind === "once" ? o.benN / 12 : o.benN);
  return opps
    .filter((o) => o.st !== "Odrzucona")
    .sort((a, b) => m(b) - m(a))
    .sort((a, b) => (a.id === "o1" ? -1 : 0) - (b.id === "o1" ? -1 : 0))
    .slice(0, 5);
}

const CTL_ROW: Record<Device["ctl"], [string, string]> = {
  control: ["Sterowanie", "color:#6FD3A6"],
  approval: ["Z zatwierdzeniem", "color:#F0B45C"],
  read: ["Tylko odczyt", "color:#A1A1AA"],
  locked: ["Zablokowane (krytyczne)", "color:#F58A8A"],
};
const PHASE_ROW: Record<string, string> = {
  requested: "Żądanie…",
  pending: "Oczekuje…",
  ack: "Potwierdzone przez sterownik…",
  failed: "Błąd komunikacji",
  approval: "Czeka na zatwierdzenie",
};

/** Wiersz tabeli urządzeń (devRow w prototypie, bez handlera). */
export function devRowView(d: DeviceEff, fname: (id: string) => string) {
  const ph = d.cmd.phase || "";
  const busy = !!ph && ph !== "confirmed";
  const stL = busy ? PHASE_ROW[ph] : d.st === "on" ? "Włączone" : d.st === "off" ? "Wyłączone" : d.st === "fault" ? "Awaria" : d.st === "meas" ? "Pomiar" : "Nieznany";
  const stS = busy ? (ph === "failed" ? "color:#F58A8A" : "color:#F0B45C") : d.st === "fault" ? "color:#F58A8A" : d.st === "on" ? "color:#EDEDEF" : "color:#8A8A93";
  return {
    id: d.id,
    name: d.name,
    fac: fname(d.fac),
    cat: d.cat,
    proto: d.proto,
    online: d.online,
    onl: d.online ? "Online" : "Offline",
    onlDot: d.online ? "background:#46C28E" : "background:transparent;border:1.5px dashed #B4B4BC",
    last: d.last,
    stL,
    stS,
    mode: d.mode,
    kw: d.kw == null ? "n/d" : N(d.kw, 1) + " kW",
    ctl: CTL_ROW[d.ctl][0],
    ctlS: CTL_ROW[d.ctl][1],
    auto: d.auto,
    kindL: d.kind === "phys" ? "ESP32" : "",
    hasKind: d.kind === "phys",
  };
}
export type DevRowView = ReturnType<typeof devRowView>;

// ── Przekształcenia (wywoływane przez ControlProvider) ───────────────────────

/** Skutki potwierdzonego wyłączenia OSW-HG-01 (globusOff w prototypie). */
export function globusOffPatch(s: ControlState, hhmm: string, today: string, actor = "K. Lewandowska"): Partial<ControlState> {
  return {
    avoided: true,
    alerts: s.alerts.map((a) =>
      a.id === "A3" ? { ...a, st: "Rozwiązany", who: a.who || actor, resN: "Wyłączono OSW-HG-01 o " + hhmm + "; potwierdzone pomiarem 2,1 kW" } : a,
    ),
    opps: s.opps.map((o) => (o.id === "o1" && o.st !== "Wdrożona" ? { ...o, st: "W trakcie wdrożenia" } : o)),
    ledger: [
      {
        d: today,
        fac: "globus",
        ev: "Wyłączenie oświetlenia hali bez obłożenia (OSW-HG-01)",
        type: "est" as const,
        amt: 58.88,
        basis: "44,16 zł/h × 1 h 20 min do zamknięcia (23:00); weryfikacja licznikiem EM-HG-0 jutro o 06:00",
        isNew: true,
      },
      ...s.ledger,
    ],
  };
}

/** Nowy szkic automatyzacji z szablonu (newDraft w prototypie). */
export function newDraftFor(key: TplKey, fac?: string, dev?: string): AutoDraft {
  const t = TPL[key];
  return {
    tpl: key,
    name: t.name,
    fac: fac || "globus",
    dev: dev || "",
    when: t.when,
    conds: t.conds.map((c, i) => ({ id: i + 1, t: c, on: true })),
    newCond: "",
    act: t.act,
    delay: t.delay,
    days: [true, true, true, true, true, true, true],
    from: "06:00",
    to: "23:30",
    appr: false,
    notify: true,
  };
}

/** DEMO: szacunek wpływu reguły (estimate w prototypie); null gdy brak urządzenia z mocą lub akcja nie off/mode. */
export function estimateDraft(dr: AutoDraft | null): AutoEstimate | null {
  if (!dr) return null;
  const d = DEVICES.find((x) => x.id === dr.dev);
  if (!d || d.kw == null) return null;
  if (dr.act !== "off" && dr.act !== "mode") return null;
  const delay = P(dr.delay) || 0;
  const events = dr.when === "res_end" ? 19 : dr.when === "occ" ? 26 : dr.when === "night" ? 30 : 22;
  const mins = dr.when === "res_end" ? 84 : dr.when === "occ" ? 60 : dr.when === "night" ? 240 : 90;
  const share = dr.act === "mode" ? 0.5 : 1;
  const days = dr.days.filter(Boolean).length / 7;
  const h = (events * days * Math.max(0, mins - delay)) / 60;
  const kwh = h * (d.kw - (d.res || 0)) * share;
  return { h, kwh, zl: kwh * 0.92, events: Math.round(events * days) };
}

/** Zdanie „GDY …, JEŻELI …, TO …” z kreatora reguły. */
export function draftSentence(dr: AutoDraft): string {
  const on = dr.conds.filter((x) => x.on);
  const delay = P(dr.delay);
  return (
    "GDY " +
    WHENS[dr.when as keyof typeof WHENS].toLowerCase() +
    (on.length ? ", JEŻELI " + on.map((x) => x.t.toLowerCase()).join(" oraz ") : "") +
    ", TO " +
    ACTS[dr.act as keyof typeof ACTS].toLowerCase() +
    (dr.dev ? " " + dr.dev : "") +
    (delay ? " po " + delay + " min" : "") +
    "."
  );
}

export const canSaveDraft = (dr: AutoDraft) => !!dr.name.trim() && (dr.act === "alert" || dr.act === "ticket" || !!dr.dev);

/** Zapis reguły (saveAuto w prototypie) → patch stanu + nowa reguła. */
export function saveDraftPatch(s: ControlState, hhmm: string, actor = "K. Lewandowska"): { patch: Partial<ControlState>; auto: Automation } | null {
  const dr = s.draft;
  if (!dr) return null;
  const est = estimateDraft(dr);
  // poprawka: id po maksimum istniejących (prototyp: length+1 mógł się powtórzyć)
  const maxN = s.autos.reduce((m, a) => Math.max(m, parseInt(a.id.slice(1), 10) || 0), 0);
  const id = "R" + (maxN + 1);
  const delay = P(dr.delay);
  const a: Automation = {
    id,
    name: dr.name || "Nowa automatyzacja",
    fac: dr.fac,
    when: WHENS[dr.when as keyof typeof WHENS],
    cond:
      dr.conds
        .filter((c) => c.on)
        .map((c) => c.t)
        .join("; ") || "Brak",
    then: (dr.dev ? dr.dev + ": " : "") + ACTS[dr.act as keyof typeof ACTS] + (delay ? " po " + delay + " min" : ""),
    on: true,
    appr: dr.appr,
    last: "jeszcze nie uruchomiona",
    res: "new",
    impact: est ? Math.round(est.zl) : 0,
    runs: 0,
    isNew: true,
  };
  const ahist = { ...s.ahist, [id]: [[hhmm, "Utworzono regułę (" + actor + ")", "Reguła aktywna" + (dr.appr ? "; każde wykonanie wymaga zatwierdzenia" : "; wykonanie automatyczne"), "ok"] as AutoHistRow] };
  return {
    auto: a,
    patch: {
      autos: [a, ...s.autos],
      autoSel: id,
      ahist,
      draft: null,
      test: "",
      opps: s.opps.map((o) => (o.id === "o1" && dr.dev === "OSW-HG-01" ? { ...o, st: "Wdrożona" } : o)),
    },
  };
}

// ── Kreator obiektu ──────────────────────────────────────────────────────────

export const PROTOCOLS: readonly (readonly [string, string])[] = [
  ["bacnet", "BACnet/IP"],
  ["modbus_tcp", "Modbus TCP"],
  ["modbus_rtu", "Modbus RTU"],
  ["mqtt", "MQTT"],
  ["http", "HTTP API"],
  ["esp32", "Bramka ESP32"],
  ["manual", "Import ręczny"],
];
export const protocolLabel = (k: string) => PROTOCOLS.find((p) => p[0] === k)?.[1] ?? k;

/** Wymagane pole testu połączenia dla protokołu ("x" = zawsze spełnione, import ręczny). */
export function wizardNeed(w: WizardState): string {
  const it = w.integ;
  return it === "bacnet" || it === "modbus_tcp" ? w.ip : it === "mqtt" ? w.broker : it === "http" ? w.endpoint : it === "esp32" ? w.gw : it === "modbus_rtu" ? w.serial : "x";
}

/** Domyślne mapowanie punktu danych na kategorię (heurystyka prototypu). */
export function autoMapPoint(label: string): string {
  if (label.indexOf("świetl") >= 0) return "Oświetlenie";
  if (label.indexOf("Moc") === 0 || label.indexOf("Energia") === 0) return "Liczniki energii";
  if (label.indexOf("AHU") >= 0 || label.indexOf("CO") >= 0) return "Wentylacja";
  if (label.indexOf("wody") >= 0 || label.indexOf("Przepływ") === 0) return "Woda";
  return "Nie mapuj";
}

export const wizardPoints = (w: WizardState) => POINTS[w.integ] ?? [];

/** Obiekt z kreatora (publishFac(false)); n = kolejny numer dla id „newN”. */
export function facilityFromWizard(w: WizardState, id: string): Facility {
  const infra = Object.keys(w.infra)
    .filter((k) => w.infra[k])
    .concat(w.custom);
  const cap = P(w.maxOcc);
  const capKw = P(w.capKw);
  const budget = P(w.budget);
  return {
    id,
    lb: "r",
    name: w.name || "Nowy obiekt",
    type: w.type || "Inny",
    addr: w.addr || "Adres nieuzupełniony",
    status: "setup",
    occ: null,
    cap,
    kw: null,
    eToday: null,
    opToday: null,
    wToday: null,
    dOn: 0,
    dAll: w.equip.length,
    x: 46,
    y: 47,
    mgr: w.mgr || "Nieprzypisany",
    hours: w.pubHours || "Nieuzupełnione",
    area: "",
    sys: w.skip ? "Brak integracji (pominięto)" : protocolLabel(w.integ),
    tiles: [
      ["Integracja", w.skip ? "Pominięta" : w.test === "ok" ? "Połączono" : "Nie przetestowano", w.skip ? "warn" : ""],
      ["Infrastruktura", pluralN(infra.length, PL.kategoria), ""],
      ["Urządzenia", pluralN(w.equip.length, PL.rekord), ""],
      ["Dane historyczne", w.imported ? "Zaimportowane" : "Brak", ""],
      ["Moc umowna", capKw !== null ? w.capKw + " kW" : "Nieznana", ""],
      ["Budżet mies.", budget !== null ? ZL(budget) : "Nieznany", ""],
    ],
    infra: infra.map((c) => [c, "Skonfigurowano, brak danych na żywo", "ok", ""] as [string, string, "ok", string]),
    inc: [],
  };
}

/** Kreator wypełniony danymi istniejącego obiektu (edycja — fd.edit w prototypie, z editId). */
export function wizardForEdit(f: Facility): WizardState {
  return blankWizard({ name: f.name, type: f.type, addr: f.addr, mgr: f.mgr, pubHours: f.hours, maxOcc: f.cap ? String(f.cap) : "", editing: true, editId: f.id });
}

/** Zapis kreatora: nowy obiekt albo aktualizacja edytowanego (bez duplikatu). */
export function publishWizardPatch(s: ControlState): { patch: Partial<ControlState>; name: string; created: boolean } {
  const w = s.wiz;
  if (w.editing && w.editId) {
    const edit: Partial<Facility> = {
      name: w.name || "Nowy obiekt",
      type: w.type || "Inny",
      addr: w.addr || "Adres nieuzupełniony",
      mgr: w.mgr || "Nieprzypisany",
      hours: w.pubHours || "Nieuzupełnione",
      cap: P(w.maxOcc),
    };
    const inExtra = s.extra.some((f) => f.id === w.editId);
    return {
      name: edit.name!,
      created: false,
      patch: inExtra
        ? { extra: s.extra.map((f) => (f.id === w.editId ? { ...f, ...edit } : f)), wiz: blankWizard() }
        : { facEdits: { ...s.facEdits, [w.editId]: { ...s.facEdits[w.editId], ...edit } }, wiz: blankWizard() },
    };
  }
  const f = facilityFromWizard(w, "new" + (s.extra.length + 1));
  return { name: f.name, created: true, patch: { extra: [...s.extra, f], wiz: blankWizard() } };
}

/** Pozycja nowego zgłoszenia z alertu (toTicket w prototypie). */
export function ticketFromAlert(s: ControlState, a: Alert, created: string): Ticket {
  // poprawka: numer po maksimum istniejących (prototyp: 1044+length-4)
  const maxN = s.tickets.reduce((m, t) => Math.max(m, parseInt(t.id.replace(/\D/g, ""), 10) || 0), 1043);
  return {
    id: "ZG-" + (maxN + 1),
    fac: a.fac,
    title: a.title,
    pri: a.sev === "crit" ? "Krytyczny" : a.sev === "warn" ? "Wysoki" : "Normalny",
    who: a.who || "Nieprzypisany",
    st: "Otwarte",
    created,
    due: "12.12",
    cost: "Do wyceny",
    src: "Alert " + a.id,
  };
}

export { STORD, facName };
