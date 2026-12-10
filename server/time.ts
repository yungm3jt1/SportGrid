/**
 * Czas: przechowujemy UTC, reguły harmonogramu szkoły są w czasie lokalnym Europe/Warsaw.
 * Bez zależności — konwersja przez Intl (obsługuje DST).
 */
export const TZ = "Europe/Warsaw";

const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function partsOf(d: Date) {
  const p: Record<string, string> = {};
  for (const x of fmt.formatToParts(d)) p[x.type] = x.value;
  return {
    y: Number(p.year),
    m: Number(p.month),
    d: Number(p.day),
    h: Number(p.hour),
    mi: Number(p.minute),
    s: Number(p.second),
  };
}

/** Przesunięcie strefy (ms) w chwili t: local - utc */
function offsetAt(t: number): number {
  const p = partsOf(new Date(t));
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  return asUtc - Math.floor(t / 1000) * 1000;
}

/** "YYYY-MM-DD" + "HH:MM" w Europe/Warsaw -> Date (UTC) */
export function warsawToUtc(date: string, time: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  let utc = guess - offsetAt(guess);
  // korekta w okolicy zmiany czasu
  utc = guess - offsetAt(utc);
  return new Date(utc);
}

/** Dzień lokalny (Europe/Warsaw) dla chwili UTC */
export function warsawDate(d: Date): string {
  const p = partsOf(d);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

export function warsawTime(d: Date): string {
  const p = partsOf(d);
  return `${String(p.h).padStart(2, "0")}:${String(p.mi).padStart(2, "0")}`;
}

/** Dodaj dni do daty kalendarzowej "YYYY-MM-DD" */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

/** 0 = niedziela ... 6 = sobota, dla daty kalendarzowej */
export function weekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function isWeekend(date: string): boolean {
  const w = weekday(date);
  return w === 0 || w === 6;
}

export const MINUTE = 60_000;

export function addMinutes(d: Date, minutes: number): Date {
  return new Date(d.getTime() + minutes * MINUTE);
}

/** Półotwarte przedziały [aStart,aEnd) i [bStart,bEnd) */
export function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime();
}
