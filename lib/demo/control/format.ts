// Formatery i pomocnicze funkcje SPORTGRID CONTROL (N, ZL, P, LN, AR, pw z prototypu) + poprawki z decyzji 4.
//
// Poprawki względem prototypu (świadome):
//  - N() nie używa Intl: ten sam wynik na serwerze i w przeglądarce (brak rozjazdu hydratacji / ICU).
//    Grupowanie jak pl-PL (CLDR minimumGroupingDigits = 2): 4 cyfry bez spacji („4200”), 5+ z twardą spacją („17 960”).
//  - minus zawsze U+2212 („−6,4 %”); prototyp mieszał „-” z toLocaleString i ręczne „−”.
//  - „-0” nie występuje (zaokrąglone do zera → „0”).
//  - ZL() łączy liczbę z „zł” twardą spacją (bez łamania wiersza między liczbą a walutą).
import { SEV, ST } from "./constants";
import type { FacStatus, Sev } from "./types";

export const NBSP = " ";
export const MINUS = "−";
export const NO_DATA = "brak danych";

/** Liczba po polsku z d miejscami po przecinku; null/NaN → „brak danych”. */
export function N(n: number | null | undefined, d = 0): string {
  if (n === null || n === undefined || Number.isNaN(n)) return NO_DATA;
  if (!Number.isFinite(n)) return NO_DATA;
  const fixed = Math.abs(n).toFixed(d);
  const [int, frac] = fixed.split(".");
  const isZero = /^0(\.0*)?$/.test(fixed);
  const grouped = int.length >= 5 ? int.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP) : int;
  return (n < 0 && !isZero ? MINUS : "") + grouped + (frac ? "," + frac : "");
}

/** Kwota w zł; null → „brak danych”. */
export function ZL(n: number | null | undefined, d = 0): string {
  if (n === null || n === undefined || Number.isNaN(n)) return NO_DATA;
  return N(n, d) + NBSP + "zł";
}

/** Kwota z 2 miejscami tylko gdy ma część ułamkową (prototyp: ZL(x, x%1?2:0)). */
export function ZLauto(n: number): string {
  return ZL(n, n % 1 ? 2 : 0);
}

/** Liczba ze znakiem „+” dla dodatnich (minus U+2212 dla ujemnych). */
export function signedN(n: number, d = 0): string {
  return (n > 0 && N(n, d) !== N(0, d) ? "+" : "") + N(n, d);
}

/** Wejście użytkownika → liczba; „” / niepoprawne → null (nieznane, NIGDY 0). */
export function P(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  const t = String(v).replace(/\s/g, "").replace(",", ".");
  if (t === "") return null;
  const x = parseFloat(t);
  return Number.isNaN(x) ? null : x;
}

/** Ścieżka SVG linii: x = i/(n-1)*W, y = H-(v-lo)/(hi-lo)*H (n = liczba slotów osi, seria może być krótsza). */
export function LN(vals: readonly number[], W: number, H: number, lo: number, hi: number, n: number): string {
  let s = "";
  for (let i = 0; i < vals.length; i++) {
    const x = (i / (n - 1)) * W;
    const y = H - ((vals[i] - lo) / (hi - lo)) * H;
    s += (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
  }
  return s;
}

/** Jak LN, domknięte do osi (wypełnienie pod linią). */
export function AR(vals: readonly number[], W: number, H: number, lo: number, hi: number, n: number): string {
  if (!vals.length) return "";
  const l = LN(vals, W, H, lo, hi, n);
  const lx = ((vals.length - 1) / (n - 1)) * W;
  return l + "L" + lx.toFixed(1) + " " + H + "L0 " + H + "Z";
}

/** DEMO: syntetyczna krzywa mocy sieci (kW) o godzinie h. */
export function pw(h: number): number {
  const s = Math.min(1, Math.max(0, (h - 5) / 3)) * Math.min(1, Math.max(0, (23.6 - h) / 2.2));
  return 720 + 460 * s + 180 * Math.exp(-Math.pow((h - 19) / 2, 2)) + 12 * Math.sin(h * 2.7);
}

/** Nazwa obiektu po id: „all” → Wszystkie obiekty, „pools” → Pływalnie (3). */
export function facName(list: readonly { id: string; name: string }[], id: string): string {
  if (id === "all") return "Wszystkie obiekty";
  if (id === "pools") return "Pływalnie (3)";
  return list.find((x) => x.id === id)?.name ?? id;
}

/** Styl kropki statusu (string CSS jak w prototypie; w JSX: style={sx(dotS(st))}). */
export function dotS(st: FacStatus | string): string {
  const c = (ST[st as FacStatus] ?? ST.setup)[1];
  if (st === "closed") return "background:transparent;border:1.5px solid #8A8A93;border-radius:2px";
  if (st === "offline") return "background:transparent;border:1.5px dashed #B4B4BC";
  if (st === "setup") return "background:transparent;border:1.5px solid #B4B4BC";
  return "background:" + c;
}

export const sevColor = (s: Sev) => SEV[s][1];
export const sevLabel = (s: Sev) => SEV[s][0];
const SEV_ORDER: Record<Sev, number> = { crit: 0, warn: 1, info: 2 };
/** Stabilne sortowanie po wadze: krytyczne → ostrzeżenia → informacje. */
export function bySev<T extends { sev: Sev }>(a: T, b: T): number {
  return SEV_ORDER[a.sev] - SEV_ORDER[b.sev];
}

// ── Liczebniki (poprawka: prototyp pisał „1 obiektów”, „2 zdjęć”) ─────────────

/** Forma rzeczownika po liczebniku: [1, 2–4 (poza 12–14), reszta], np. ["obiekt","obiekty","obiektów"]. */
export function plural(n: number, forms: readonly [string, string, string]): string {
  const a = Math.abs(n);
  if (a === 1) return forms[0];
  const d = a % 10;
  const dd = a % 100;
  if (d >= 2 && d <= 4 && !(dd >= 12 && dd <= 14)) return forms[1];
  return forms[2];
}
/** „7 obiektów”, „1 obiekt”, „3 obiekty”. */
export const pluralN = (n: number, forms: readonly [string, string, string]) => `${N(n)} ${plural(n, forms)}`;

export const PL = {
  obiekt: ["obiekt", "obiekty", "obiektów"],
  urzadzenie: ["urządzenie", "urządzenia", "urządzeń"],
  alert: ["alert", "alerty", "alertów"],
  rekomendacja: ["rekomendacja", "rekomendacje", "rekomendacji"],
  zdjecie: ["zdjęcie", "zdjęcia", "zdjęć"],
  punkt: ["punkt", "punkty", "punktów"],
  rekord: ["rekord", "rekordy", "rekordów"],
  kategoria: ["kategoria", "kategorie", "kategorii"],
  raz: ["raz", "razy", "razy"],
  dzien: ["dzień", "dni", "dni"],
  osoba: ["osoba", "osoby", "osób"],
  zgloszenie: ["zgłoszenie", "zgłoszenia", "zgłoszeń"],
  regula: ["reguła", "reguły", "reguł"],
} as const satisfies Record<string, readonly [string, string, string]>;

// ── Zegar Europe/Warsaw (decyzja 4: prawdziwy czas zamiast symulowanego 21:40) ──
// Wywołuj WYŁĄCZNIE po stronie klienta (useNow/useControl().clock), żeby nie rozjechać hydratacji.

const TZ = "Europe/Warsaw";
const fmtHm = new Intl.DateTimeFormat("pl-PL", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const fmtHms = new Intl.DateTimeFormat("pl-PL", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const fmtLong = new Intl.DateTimeFormat("pl-PL", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const fmtDmy = new Intl.DateTimeFormat("pl-PL", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" });

/** „21:40” albo „21:40:05”. */
export function warsawClock(d: Date, sec = false): string {
  return (sec ? fmtHms : fmtHm).format(d);
}
/** „czwartek 10 grudnia 2026” (bez przecinka po dniu tygodnia, jak w projekcie). */
export function warsawLongDate(d: Date): string {
  const p = Object.fromEntries(fmtLong.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.weekday} ${p.day} ${p.month} ${p.year}`;
}
/** „10.12.2026”. */
export function warsawDate(d: Date): string {
  return fmtDmy.format(d);
}
/** „10.12”. */
export function warsawDayMonth(d: Date): string {
  return warsawDate(d).slice(0, 5);
}
