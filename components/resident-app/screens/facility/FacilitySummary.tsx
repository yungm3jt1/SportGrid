"use client";

import type { MouseEvent } from "react";
import { KVRow } from "../../ui/Rows";
import type { OrderView } from "../../state/selectors";
import { TERM_ID, scrollToTerm } from "./shared";

// Podsumowanie zamówienia pod paskiem trasy ("Bilety", "Kiedy", "Wejście", "Płatność").
// Każdy wiersz prowadzi do sekcji "Termin", gdzie te wartości się zmienia.
// Prototyp owijał <dt>/<dd> w <a> (niepoprawny HTML: w <dl> mogą być tylko <div>/<dt>/<dd>).
// KVRow renderuje <div><dt/><dd/></div> i kładzie nad wierszem przezroczysty link — semantyka listy zostaje.
export function FacilitySummary({ o }: { o: OrderView }) {
  // Jedno przechwycenie na całej liście zamiast onClick w każdym wierszu: zatrzymujemy zmianę hasha
  // (patrz scrollToTerm), ale link nadal ma href, więc działa jak link dla czytników i bez JS.
  const onClickCapture = (e: MouseEvent<HTMLDListElement>) => {
    if ((e.target as HTMLElement).closest(`a[href="#${TERM_ID}"]`)) {
      e.preventDefault();
      scrollToTerm();
    }
  };

  return (
    <>
      <dl onClickCapture={onClickCapture} className="m-0 flex flex-col px-[16px] pt-[4px]">
        {o.summaryRows.map(([k, v]) => (
          // box-content: prototyp ma height 48 + border 1 bez border-box (wiersz 49 px), a preflight Tailwinda daje border-box.
          <KVRow key={k} label={k} value={v} href={`#${TERM_ID}`} className="box-content" />
        ))}
      </dl>
      {/* Prawdziwy obiekt (OSM): zanim ktoś kupi bilet, mówimy wprost, że grafik i cena są demonstracyjne.
          Pełna atrybucja OSM jest na końcu arkusza (FacilityDataSource). */}
      {o.fv.content.dataNote ? (
        <p className="mx-[16px] mb-0 mt-[10px] text-[13px] leading-[1.45] text-sg-text-2">{o.fv.content.dataNote}</p>
      ) : null}
    </>
  );
}
