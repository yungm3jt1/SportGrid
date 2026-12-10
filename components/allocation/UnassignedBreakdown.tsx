import { formatNumber, plural } from "@/lib/client";

/**
 * Dlaczego zgłoszenia zostały bez terminu — rozdzielone na:
 *  - ograniczenia twarde: żadna kolejność ani algorytm nie znajdzie terminu (godziny, budżet, wielkość grupy, brak obiektu, brak wolnego slotu),
 *  - konkurencję: termin istniał, ale ktoś inny go dostał (tu algorytm wybiera, komu przydzielić).
 */
const HARD: { code: string; title: string; why: string; fix: string }[] = [
  { code: "OUTSIDE_WINDOW", title: "Poza godzinami udostępnienia", why: "Zgłoszony czas wypada poza oknami MOSiR lub w zajęciach szkoły.", fix: "Wydłużenie okien po lekcjach lub otwarcie w weekend." },
  { code: "NO_FEASIBLE_ASSIGNMENT", title: "Brak wolnego terminu w oknie", why: "Wszystkie terminy w akceptowanym przedziale są już zarezerwowane.", fix: "Więcej obiektów w okolicy albo większa elastyczność grupy." },
  { code: "BUDGET", title: "Za niski budżet", why: "Każdy pasujący termin kosztuje więcej niż limit zgłoszenia.", fix: "Bezpłatne godziny lub dopłaty gminy dla grup." },
  { code: "CAPACITY", title: "Za duża grupa", why: "Żaden zasób nie pomieści tylu osób naraz.", fix: "Podział grupy lub większy obiekt." },
  { code: "NO_COMPATIBLE_RESOURCE", title: "Brak pasującego obiektu", why: "Żaden obiekt nie oferuje tej dyscypliny albo przyjmuje tylko zarejestrowane grupy.", fix: "Nowy zasób lub rejestracja grupy." },
];

export interface ReasonCounts {
  [code: string]: number | undefined;
}

export function UnassignedBreakdown({ fifo, algo, compact }: { fifo: ReasonCounts; algo: ReasonCounts; compact?: boolean }) {
  const sum = (c: ReasonCounts, codes: string[]) => codes.reduce((n, k) => n + (c[k] ?? 0), 0);
  const hardCodes = HARD.map((h) => h.code);
  const known = new Set([...hardCodes, "CONFLICT"]);
  const other = [...new Set([...Object.keys(fifo), ...Object.keys(algo)])].filter((k) => !known.has(k));
  const hardAlgo = sum(algo, hardCodes) + sum(algo, other);
  const hardFifo = sum(fifo, hardCodes) + sum(fifo, other);
  const conflictAlgo = algo.CONFLICT ?? 0;
  const conflictFifo = fifo.CONFLICT ?? 0;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr]" data-testid="unassigned-breakdown">
      <section className="rounded-lg border border-line bg-surface p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 className="font-semibold">Ograniczenia twarde</h4>
          <p className="text-sm tabular text-ink-muted">
            algorytm {formatNumber(hardAlgo)} · FIFO {formatNumber(hardFifo)}
          </p>
        </div>
        <p className="mt-0.5 text-sm text-ink-muted">Tych zgłoszeń nie obsłuży żadna metoda przydziału — potrzebna jest zmiana podaży albo samego zgłoszenia.</p>
        <ul className="mt-3 divide-y divide-line">
          {HARD.filter((h) => (algo[h.code] ?? 0) + (fifo[h.code] ?? 0) > 0).map((h) => (
            <li key={h.code} className="py-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[15px] font-medium">{h.title}</p>
                <p className="shrink-0 text-sm tabular">
                  {formatNumber(algo[h.code] ?? 0)}
                  {(fifo[h.code] ?? 0) !== (algo[h.code] ?? 0) && <span className="text-ink-muted"> (FIFO {formatNumber(fifo[h.code] ?? 0)})</span>}
                </p>
              </div>
              {!compact && (
                <p className="text-sm text-ink-muted">
                  {h.why} <span className="text-ink">Co pomoże:</span> {h.fix}
                </p>
              )}
            </li>
          ))}
          {other.map((k) => (
            <li key={k} className="flex justify-between py-2.5 text-[15px]">
              <span>{k}</span>
              <span className="tabular">{formatNumber(algo[k] ?? 0)}</span>
            </li>
          ))}
          {hardAlgo + hardFifo === 0 && <li className="py-2.5 text-sm text-ink-muted">Brak — każde zgłoszenie miało przynajmniej jeden możliwy termin.</li>}
        </ul>
      </section>

      <section className="rounded-lg border border-brand/25 bg-brand-soft/40 p-4">
        <h4 className="font-semibold">Konkurencja o te same terminy</h4>
        <p className="mt-0.5 text-sm text-ink-muted">Termin istniał, ale przypadł innej grupie. Tylko tu kolejność przydziału ma znaczenie.</p>
        <dl className="mt-3 grid grid-cols-2 gap-3">
          <div className="rounded-md bg-surface p-3">
            <dt className="text-sm text-ink-muted">FIFO</dt>
            <dd className="text-2xl font-semibold tabular">{formatNumber(conflictFifo)}</dd>
          </div>
          <div className="rounded-md bg-surface p-3">
            <dt className="text-sm text-ink-muted">Algorytm</dt>
            <dd className="text-2xl font-semibold tabular text-brand-ink">{formatNumber(conflictAlgo)}</dd>
          </div>
        </dl>
        <p className="mt-3 text-sm">
          {conflictFifo > conflictAlgo
            ? `Algorytm rozwiązał ${plural(conflictFifo - conflictAlgo, "konflikt", "konflikty", "konfliktów")}: przesunął grupy elastyczne na inne godziny lub obiekty, robiąc miejsce dla grup o sztywnym terminie.`
            : conflictFifo === conflictAlgo
              ? "Tyle samo konfliktów w obu metodach — przy tej podaży nie było lepszego ułożenia o większej liczbie obsłużonych grup."
              : "Algorytm zostawił więcej konfliktów, bo zyskał w innym miejscu (cel: liczba obsłużonych grup, potem preferencje)."}
        </p>
      </section>
    </div>
  );
}

/** Zliczenie powodów z listy Unassigned (rekomendacja na najbliższe dni). */
export function countReasons(list: { reason: string }[] = []): ReasonCounts {
  const out: ReasonCounts = {};
  for (const u of list) out[u.reason] = (out[u.reason] ?? 0) + 1;
  return out;
}
