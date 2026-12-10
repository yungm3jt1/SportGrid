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
import { cn } from "../../ui/cn";

// Arkusz wyników (396 px, po rozwinięciu 520 px). Pasek zapytania ("Pływanie" / "Dziś 18:00 · 2 osoby")
// rysuje TopBar nad mapą — tutaj jest tylko lista, notka i przycisk "Wybierz …".
// Zaznaczenie działa jak lista przejazdów: dotknięcie wiersza tylko zaznacza (i podświetla pinezkę
// na mapie), a dopiero CTA otwiera obiekt. Dzięki temu można porównać ofertę bez skakania po ekranach.

/** Opóźnienie kolejnych wierszy (prototyp: n * 70 ms) — lista „wsypuje się” od góry. */
const STAGGER_MS = 70;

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
          <p className="mx-[12px] mb-0 mt-[14px] text-[13px] leading-[1.45] text-sg-text-2">{RESULTS_NOTE}</p>
        )}
      </div>

      <div className="px-[16px] pb-[30px] pt-[12px]">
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
      </div>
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
        "transition-[background,box-shadow] duration-[160ms] ease-[ease]",
        "animate-[sg-fade_320ms_ease_both]",
        // Zaznaczenie = biała ramka 2 px wewnątrz (inset), więc wiersz nie zmienia rozmiaru i lista nie skacze.
        on ? "bg-sg-surface shadow-[inset_0_0_0_2px_#F5F5F5]" : "bg-transparent",
      )}
      // Opóźnienie zależy od pozycji w liście, więc jest dynamiczne (inline style).
      style={{ animationDelay: `${index * STAGGER_MS}ms` }}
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
