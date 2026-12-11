// DEMO: typy danych demonstracyjnych SPORTGRID CONTROL (kształt 1:1 z prototypu template.html).

export type FacStatus = "ok" | "warn" | "crit" | "closed" | "offline" | "setup";
export type Flag = "" | "warn" | "crit";
export type InfraSt = "ok" | "warn" | "crit";

export interface Facility {
  id: string;
  /** strona etykiety znacznika na mapie: l = po lewej, r = po prawej */
  lb: "l" | "r";
  name: string;
  type: string;
  addr: string;
  status: FacStatus;
  occ: number | null;
  cap: number | null;
  kw: number | null;
  eToday: number | null;
  opToday: number | null;
  wToday: number | null;
  dOn: number;
  dAll: number;
  /** pozycja na schemacie mapy, % szerokości / wysokości */
  x: number;
  y: number;
  mgr: string;
  hours: string;
  area: string;
  sys: string;
  /** [etykieta, wartość, flaga] */
  tiles: [string, string, Flag][];
  /** [nazwa, stan, status, id urządzenia lub ""] */
  infra: [string, string, InfraSt, string][];
  /** [data, opis, status] */
  inc: [string, string, string][];
}

export interface FinRow {
  en: number;
  heat: number;
  water: number;
  rev: number;
  vis: number;
  hrs: number;
  bud: number;
  integ: number;
}

export type DevCtl = "control" | "approval" | "read" | "locked";
export type DevSt = "on" | "off" | "meas" | "unknown" | "fault";
export type DevKind = "ext" | "phys" | "sim";

export interface Device {
  id: string;
  name: string;
  fac: string;
  cat: string;
  proto: string;
  kind: DevKind;
  online: boolean;
  last: string;
  st: DevSt;
  mode: string;
  kw: number | null;
  /** moc resztkowa po wyłączeniu (kW) */
  res?: number;
  ctl: DevCtl;
  crit?: boolean;
  /** DEMO: polecenia zawsze kończą się brakiem potwierdzenia (OSW-AR-EXT) */
  fail?: boolean;
  auto: string;
  modes?: string[];
  sched?: string;
  params: [string, string][];
  fails: [string, string, string][];
}

export type Sev = "crit" | "warn" | "info";

export interface Alert {
  id: string;
  sev: Sev;
  cat: string;
  fac: string;
  time: string;
  title: string;
  tel: string;
  impact: string;
  rec: string;
  who: string;
  /** Nowy | Potwierdzony | Przypisany | W trakcie | Zaplanowany | Rozwiązany */
  st: string;
  dev: string;
  resN?: string;
  ticket?: string;
}

export type OppKind = "save" | "rev" | "once";
export type OppSt = "Nowa" | "Do analizy" | "Zatwierdzona" | "W trakcie wdrożenia" | "Wdrożona" | "Odrzucona";

export interface Opp {
  id: string;
  title: string;
  fac: string;
  cat: string;
  problem: string;
  data: string;
  cost: string;
  action: string;
  impl: string;
  implN: number;
  ben: string;
  benN: number;
  kind: OppKind;
  pay: string;
  eff: string;
  effN: number;
  conf: number;
  dev: string;
  st: OppSt;
  short: string;
}

export type AutoRes = "ok" | "fail" | "new" | "off";

export interface Automation {
  id: string;
  name: string;
  /** id obiektu, "pools" (pływalnie) albo "all" */
  fac: string;
  when: string;
  cond: string;
  then: string;
  on: boolean;
  appr: boolean;
  last: string;
  res: AutoRes;
  impact: number;
  runs: number;
  isNew?: boolean;
}

/** [czas, wyzwalacz, wynik, ok|fail] */
export type AutoHistRow = [string, string, string, "ok" | "fail"];

export type LedgerType = "meas" | "est" | "rev" | "fcst" | "inv";

export interface LedgerRow {
  d: string;
  fac: string;
  ev: string;
  type: LedgerType;
  amt: number;
  basis: string;
  isNew?: boolean;
}

export interface LogEntry {
  dev: string;
  t: string;
  a: string;
  by: string;
  r: string;
}

export interface Ticket {
  id: string;
  fac: string;
  title: string;
  pri: string;
  who: string;
  st: string;
  created: string;
  due: string;
  cost: string;
  src: string;
}

export interface Maint {
  eq: string;
  fac: string;
  war: string;
  left: string;
  cond: string;
  next: string;
  cost: string;
  tech: string;
  hist: string;
  flag: string;
  lvl: Flag;
}

export type CalEvent = [number, string, Flag];

export interface Integration {
  name: string;
  type: string;
  fac: string;
  st: "ok" | "warn" | "err" | "sim";
  dev: number;
  pts: number;
  sync: string;
  fresh: string;
  err: string;
  perm: string;
  kind: DevKind;
}

export type UserRow = [string, string, string, string, string];

// ── Stan dynamiczny ──────────────────────────────────────────────────────────

export type CmdPhase = "" | "requested" | "pending" | "ack" | "confirmed" | "failed" | "approval";
export type CmdKind = "power" | "mode" | "sched";

/** Nadpisania urządzenia + przebieg ostatniego polecenia (state.dev[id] w prototypie). */
export interface DevOverride {
  phase?: CmdPhase;
  kind?: CmdKind;
  val?: string;
  label?: string;
  /** faza → HH:MM:SS */
  times?: Partial<Record<Exclude<CmdPhase, "">, string>>;
  st?: DevSt;
  kw?: number | null;
  mode?: string;
  sched?: string;
}

/** Urządzenie z nałożonymi nadpisaniami (eff() w prototypie). */
export interface DeviceEff extends Device {
  base: Device;
  cmd: DevOverride;
}

export interface AutoDraftCond {
  id: number;
  t: string;
  on: boolean;
}

export interface AutoDraft {
  tpl: string;
  name: string;
  fac: string;
  dev: string;
  when: string;
  conds: AutoDraftCond[];
  newCond: string;
  act: string;
  delay: string;
  days: boolean[];
  from: string;
  to: string;
  appr: boolean;
  notify: boolean;
}

export interface AutoEstimate {
  h: number;
  kwh: number;
  zl: number;
  events: number;
}

export interface WizardEquip {
  n: string;
  c: string;
  kw: string;
}

export interface WizardState {
  step: number;
  name: string;
  type: string;
  addr: string;
  lat: string;
  lng: string;
  pinned: boolean;
  desc: string;
  mgr: string;
  photos: number;
  infra: Record<string, boolean>;
  custom: string[];
  newCat: string;
  equip: WizardEquip[];
  eqName: string;
  eqCat: string;
  eqKw: string;
  integ: string;
  ip: string;
  port: string;
  devId: string;
  auth: string;
  user: string;
  secret: string;
  serial: string;
  baud: string;
  parity: string;
  slave: string;
  broker: string;
  topic: string;
  endpoint: string;
  gw: string;
  pair: string;
  perm: string;
  test: "idle" | "running" | "ok" | "fail";
  map: Record<string, string>;
  skip: boolean;
  tariff: string;
  capKw: string;
  priceKwh: string;
  heatT: string;
  heatPrice: string;
  waterM3: string;
  budget: string;
  maint: string;
  staff: string;
  imported: boolean;
  sales: boolean;
  pubHours: string;
  maxOcc: string;
  tickets: boolean;
  excl: boolean;
  ticketPrice: string;
  resPrice: string;
  amen: Record<string, boolean>;
  qr: boolean;
  eacc: boolean;
  saved: string;
  /** edycja istniejącego obiektu (poprawka błędu prototypu: zapis aktualizuje, nie duplikuje) */
  editing?: boolean;
  editId?: string;
}

export interface RoiInputs {
  fac: string;
  integ: string;
  kwh: string;
  price: string;
  media: string;
  red: string;
  opex: string;
  rev: string;
}
