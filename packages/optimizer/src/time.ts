/** Wewnętrznie czas = liczba całkowita minut od epoki UTC. Przedziały półotwarte [start, end). */

export function toMin(iso: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error(`Nieprawidłowa data ISO: ${iso}`);
  return Math.floor(ms / 60_000);
}

export function toIso(min: number): string {
  return new Date(min * 60_000).toISOString();
}

export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export interface Interval {
  start: number;
  end: number;
}

/** Scala nakładające się lub stykające przedziały. Wejście nie jest modyfikowane. */
export function mergeIntervals(items: Interval[]): Interval[] {
  const sorted = [...items].filter((i) => i.end > i.start).sort((a, b) => a.start - b.start || a.end - b.end);
  const out: Interval[] = [];
  for (const it of sorted) {
    const last = out[out.length - 1];
    if (last && it.start <= last.end) last.end = Math.max(last.end, it.end);
    else out.push({ start: it.start, end: it.end });
  }
  return out;
}

/** Zwraca przedział z listy (posortowanej, scalonej), który w całości zawiera [start, end). */
export function containing(windows: Interval[], start: number, end: number): Interval | undefined {
  return windows.find((w) => w.start <= start && end <= w.end);
}

const warsawHour = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', hourCycle: 'h23' });
const warsawTime = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function warsawHourOf(min: number): number {
  return Number(warsawHour.format(new Date(min * 60_000)));
}

export function formatWarsaw(min: number): string {
  return warsawTime.format(new Date(min * 60_000));
}

export function formatZl(grosze: number): string {
  return `${(grosze / 100).toFixed(2).replace('.', ',')} zł`;
}
