type Grosze = number;
type ISODateString = string;

export const TZ = "Europe/Warsaw";

const money = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" });

/** 4500 -> „45,00 zł”, 0 -> „Bezpłatnie”. */
export function formatPrice(grosze: Grosze): string {
  return grosze === 0 ? "Bezpłatnie" : money.format(grosze / 100);
}

const timeFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
const longDayFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });

export const formatTime = (iso: ISODateString) => timeFmt.format(new Date(iso));
export const formatDay = (iso: ISODateString) => dayFmt.format(new Date(iso));
export const formatLongDay = (iso: ISODateString) => longDayFmt.format(new Date(iso));
export const formatRange = (start: ISODateString, end: ISODateString) => `${formatTime(start)}–${formatTime(end)}`;

/** „mm:ss” dla countdownu. */
export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Offset Europe/Warsaw względem UTC w minutach dla danej chwili (60 lub 120). */
function warsawOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** Lokalny czas warszawski (YYYY-MM-DD, hh:mm) -> ISO UTC. */
export function warsawToUtc(ymd: string, hour: number, minute = 0): ISODateString {
  const [y, m, d] = ymd.split("-").map(Number);
  const naive = Date.UTC(y, m - 1, d, hour, minute);
  const offset = warsawOffsetMinutes(new Date(naive));
  return new Date(naive - offset * 60000).toISOString();
}

/** Data kalendarzowa w Warszawie jako YYYY-MM-DD. */
export function warsawYmd(at: Date | ISODateString = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(at));
}

/** Zakres UTC [00:00, 24:00) danego dnia warszawskiego. */
export function warsawDayRange(ymd: string): { from: ISODateString; to: ISODateString } {
  const [y, m, d] = ymd.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return { from: warsawToUtc(ymd, 0), to: warsawToUtc(next, 0) };
}

/** Przedziały półotwarte [start, end) — 17–18 i 18–19 nie kolidują. */
export function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string, bufferMin = 0): boolean {
  const buf = bufferMin * 60000;
  return Date.parse(aStart) < Date.parse(bEnd) + buf && Date.parse(bStart) < Date.parse(aEnd) + buf;
}

/** YYYY-MM-DD + n dni (arytmetyka kalendarzowa, bez stref). */
export function addDaysYmd(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Poniedziałek tygodnia zawierającego ymd. */
export function mondayOf(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return addDaysYmd(ymd, -dow);
}

const ymdLabelFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
/** „pt., 11 gru” dla YYYY-MM-DD. */
export const formatYmd = (ymd: string) => ymdLabelFmt.format(new Date(`${ymd}T12:00:00Z`));

const dtFmt = new Intl.DateTimeFormat("pl-PL", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const formatDateTime = (iso: string) => dtFmt.format(new Date(iso));

/** Minuty od północy (czas warszawski) dla chwili ISO. */
export function warsawMinutes(iso: string): number {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  return Number(p.find((x) => x.type === "hour")?.value) * 60 + Number(p.find((x) => x.type === "minute")?.value);
}

export function formatPercent(v: number, digits = 0): string {
  return `${(v * 100).toLocaleString("pl-PL", { maximumFractionDigits: digits, minimumFractionDigits: digits })}%`;
}

export const formatNumber = (n: number) => n.toLocaleString("pl-PL");

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

// OTHER: obiekt skonfigurowany przez operatora (kontrakt v0.3, dodane przez Agenta 2 przy integracji)
export const FACILITY_KIND_LABEL = { PITCH: "Orlik", HALL: "Sala gimnastyczna", POOL: "Basen", OTHER: "Obiekt sportowy" } as const;

export const SPORT_LABEL: Record<string, string> = {
  FOOTBALL: "Piłka nożna",
  FUTSAL: "Futsal",
  BASKETBALL: "Koszykówka",
  VOLLEYBALL: "Siatkówka",
  BADMINTON: "Badminton",
  FITNESS: "Fitness",
  SWIMMING: "Pływanie",
};

export const ROLE_LABEL = {
  RESIDENT: "Mieszkaniec",
  SCHOOL: "Szkoła",
  OPERATOR: "Operator MOSiR",
  MUNICIPAL: "Gmina",
} as const;

export const BLOCK_TYPE_LABEL = {
  SCHOOL: "Zajęcia szkoły",
  OPERATOR: "Okno MOSiR",
  MAINTENANCE: "Serwis",
} as const;

export const UNASSIGNED_REASON_LABEL: Record<string, string> = {
  NO_COMPATIBLE_RESOURCE: "Brak pasującego obiektu",
  OUTSIDE_WINDOW: "Poza godzinami otwarcia",
  CAPACITY: "Za duża grupa",
  BUDGET: "Przekroczony budżet",
  CONFLICT: "Kolizja z innym przydziałem",
  NO_FEASIBLE_ASSIGNMENT: "Brak wolnego terminu",
};

/** Polska odmiana liczebników: plural(3, "miejsce", "miejsca", "miejsc") → "3 miejsca". */
export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n);
  const form =
    abs === 1 ? one : abs % 10 >= 2 && abs % 10 <= 4 && (abs % 100 < 12 || abs % 100 > 14) ? few : many;
  return `${formatNumber(n)} ${form}`;
}
