"use client";

import { useMemo } from "react";
import { useResident } from "../state/store";
import {
  RESULTS_NOTE,
  chooseLabel,
  isResultsLoading,
  resultsList,
  selectedResultId,
  type ResultItem,
} from "../state/selectors";
import { Button } from "../ui/Button";
import { ResultsSkeleton } from "../ui/Skeleton";
import { SheetFooter } from "../sheet/SheetFooter";
import { cn } from "../../ui/cn";

// Arkusz wyników (396 px, po rozwinięciu 520 px). Pasek zapytania ("Pływanie" / "Dziś 18:00 · 2 osoby")
// rysuje TopBar nad mapą — tutaj jest tylko lista, notka i przycisk "Wybierz …".
// Zaznaczenie działa jak lista przejazdów: dotknięcie wiersza tylko zaznacza (i podświetla pinezkę
// na mapie), a dopiero CTA otwiera obiekt. Dzięki temu można porównać ofertę bez skakania po ekranach.

/** Opóźnienie kolejnych wierszy (prototyp: n * 70 ms) — lista „wsypuje się” od góry. */
const STAGGER_MS = 70;
/** Z prawdziwymi obiektami lista bywa długa: od 7. wiersza bez dalszego czekania (wiersz 20 nie czeka 1,4 s). */
const STAGGER_CAP = 6;

/** Wysokość bloku CTA (12 + przycisk 56 + dół 30 lub wstawka paska Home) — tyle miejsca zostawia lista. */
export const CTA_H_CSS = "calc(68px + max(30px, var(--sg-sab, 0px)))";
/** Blok CTA w slocie stopki: kolory i odstępy jak w prototypie, dół rośnie do wstawki paska Home. */
export const CTA_BLOCK = "bg-sg-canvas px-[16px] pb-[max(30px,var(--sg-sab,0px))] pt-[12px]";

export function Results() {
  const { state, actions, data } = useResident();

  // Jedno wyliczenie listy na render: ten sam ranking trafia do wierszy, etykiety CTA i zaznaczenia.
  const list = useMemo(() => resultsList(state, data), [state, data]);

  // Błąd katalogu: isResultsLoading byłoby wtedy true w nieskończoność, więc sprawdzamy go pierwszy.
  const failed = data.status === "error" || (!isResultsLoading(state, data) && list.length === 0 && Boolean(data.availabilityError));
  const loading = !failed && isResultsLoading(state, data);
  const selected = loading ? null : selectedResultId(state, list);
  const empty = !loading && !failed && list.length === 0;
  // Wszystkie obiekty są na liście, ale żaden nie ma wolnego terminu o wybranej godzinie.
  const allTaken = !loading && !failed && list.length > 0 && list.every((r) => !r.available);
  const hourLabel = `${state.filters.hour}:00`;

  return (
    <div className="absolute inset-[18px_0_0_0] flex flex-col animate-[sg-fade_260ms_ease]">
      <div className="flex grow flex-col gap-[2px] overflow-y-auto px-[8px]">
        {loading && <ResultsSkeleton />}

        {failed && (
          // Prototyp nie ma stanu błędu — ton jak w komunikacie "Nie znaleźliśmy takiego obiektu".
          <div role="alert" className="flex flex-col items-start gap-[4px] px-[12px] pt-[14px]">
            <p className="m-0 text-[15px] leading-[1.5] text-sg-text-2">
              Nie udało się pobrać wolnych terminów. Sprawdź połączenie i spróbuj ponownie.
            </p>
            <Button variant="text" onClick={data.retry}>
              Spróbuj ponownie
            </Button>
          </div>
        )}

        {empty && (
          <p role="status" className="mx-[12px] mb-0 mt-[14px] text-[15px] leading-[1.5] text-sg-text-2">
            Nie znaleźliśmy obiektów dla tej aktywności. Zmień aktywność albo termin.
          </p>
        )}

        {allTaken && (
          <p role="status" className="mx-[12px] mb-[6px] mt-[4px] text-[13px] leading-[1.45] text-sg-text-2">
            O {hourLabel} wszystko jest zajęte. Wybierz obiekt, żeby zobaczyć inne godziny, albo zmień dzień.
          </p>
        )}

        {!loading &&
          !failed &&
          list.map((r, n) => (
            <ResultRow key={r.id} item={r} index={n} on={r.id === selected} onPick={() => actions.selectResult(r.id)} />
          ))}

        {state.resultsExpanded && !loading && !failed && list.length > 0 && (
          // Notka pojawia się, gdy arkusz już rośnie (opóźnienie 120 ms), zamiast „wyskakiwać” w klatce 0.
          <p className="mx-[12px] mb-0 mt-[14px] animate-[sg-fade_220ms_ease_120ms_both] text-[13px] leading-[1.45] text-sg-text-2">
            {RESULTS_NOTE}
          </p>
        )}
      </div>

      {/* Miejsce pod CTA — samo CTA stoi w slocie stopki (przy dolnej krawędzi także w trakcie ruchu arkusza). */}
      <div aria-hidden="true" className="shrink-0" style={{ height: CTA_H_CSS }} />
      <SheetFooter className={`${CTA_BLOCK} animate-[sg-fade_260ms_ease]`}>
        {empty || failed ? (
          // Bez wyników CTA "Wybierz …" nie ma czego otworzyć — prowadzimy z powrotem do wyszukiwania.
          <Button className="w-full" onClick={actions.openSearch}>
            Zmień wyszukiwanie
          </Button>
        ) : (
          <Button
            className="w-full"
            disabled={loading}
            // Podczas ładowania prototyp pokazuje kursor "progress", nie "not-allowed" — to nie błąd, tylko czekanie.
            dim={loading ? "progress" : undefined}
            onClick={actions.chooseResult}
          >
            {chooseLabel(state, data, list)}
          </Button>
        )}
      </SheetFooter>
    </div>
  );
}

/** Jeden wiersz wyniku: "Polecany", nazwa, dojście · dostępność, a po prawej cena i jednostka. */
function ResultRow({ item, index, on, onPick }: { item: ResultItem; index: number; on: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPick}
      className={cn(
        "flex shrink-0 items-center gap-[12px] rounded-[8px] border-0 p-[12px] text-left text-sg-text",
        // transform w liście: inaczej ugięcie .97 z reguły globalnej przyskakuje bez przejścia (iOS).
        "transition-[transform,background,box-shadow] duration-[120ms,160ms,160ms] ease-[ease]",
        "animate-[sg-fade_320ms_ease_both]",
        // Zaznaczenie = biała ramka 2 px wewnątrz (inset), więc wiersz nie zmienia rozmiaru i lista nie skacze.
        on ? "bg-sg-surface shadow-[inset_0_0_0_2px_#F5F5F5]" : "bg-transparent",
      )}
      // Opóźnienie zależy od pozycji w liście, więc jest dynamiczne (inline style).
      style={{ animationDelay: `${Math.min(index, STAGGER_CAP) * STAGGER_MS}ms` }}
    >
      <span className="flex grow flex-col gap-[3px]">
        {item.top && <span className="text-[12px] font-[600] text-sg-text-2">Polecany</span>}
        <span className="text-[17px] font-[600] tracking-[-0.01em]">{item.name}</span>
        <span className="text-[13px] text-sg-text-2">
          {item.walk} · {/* Kolor dostępności pochodzi z danych (biały / szary / ostrzeżenie), stąd style. */}
          <span style={{ color: item.color }}>{item.avail}</span>
        </span>
      </span>
      <span className="flex flex-col items-end gap-[2px]">
        <span className="text-[17px] font-[600]">{item.price}</span>
        <span className="text-[12px] text-sg-text-2">{item.unit}</span>
      </span>
    </button>
  );
}
