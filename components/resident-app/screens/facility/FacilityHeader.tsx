"use client";

import { Icon } from "../../ui/Icon";
import type { OrderView } from "../../state/selectors";
import { TONE_CLASS } from "./shared";

// Nagłówek obiektu: "Wróć", nazwa 34 px / 800 i linia „adres · dostępność”.
// Górny padding 56 px (--sg-top) zostawia miejsce na pasek statusu telefonu — arkusz jest wtedy pełnoekranowy;
// w trybie standalone rośnie do wstawki Dynamic Island.
export function FacilityHeader({ o, onBack }: { o: OrderView; onBack: () => void }) {
  return (
    <div className="flex flex-col px-[16px] pb-[14px] pt-[var(--sg-top,56px)]">
      <button
        type="button"
        aria-label="Wróć"
        onClick={onBack}
        // -12 px: ikona 20 px ma się zrównać z lewą krawędzią tekstu, a cel dotyku zostaje 44 px.
        className="-ml-[12px] flex size-[44px] items-center justify-center border-0 bg-transparent text-sg-text"
      >
        <Icon name="back" />
      </button>
      <h1 data-sg-focus tabIndex={-1} className="outline-none mb-[6px] mt-[4px] text-[34px] font-[800] leading-[1.05] tracking-[-0.035em]">{o.fv.name}</h1>
      <span className="text-[14px] text-sg-text-2">
        {o.fv.addr} · <span className={TONE_CLASS[o.avail.tone]}>{o.avail.text}</span>
      </span>
    </div>
  );
}
