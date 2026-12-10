"use client";

import { cn } from "@/components/ui/cn";
import type { DayIndex } from "../../state/types";
import type { OrderView } from "../../state/selectors";
import type { DayInfo } from "../../data/useResidentData";
import type { ResidentActions } from "../../state/store";
import { Chip } from "../../ui/Chip";
import { Segmented } from "../../ui/Segmented";
import { Stepper } from "../../ui/Stepper";
import { SectionTitle, TERM_ID } from "./shared";

// Sekcja "Termin": dzień → (bilet: godzina + czas wejścia | na wyłączność: lista slotów) → liczba osób.
// Dzień jest wspólny z wyszukiwarką (filters.dayIndex), więc zmiana tu zmienia też wyniki — jak w prototypie.

// Wygląd wiersza slotu na wyłączność (prototyp: on / off / dead).
const SLOT_ON = "bg-sg-text text-sg-canvas";
const SLOT_OFF = "bg-sg-surface-2 text-sg-text";
// Zajęty: przezroczysty z obwódką do środka, żeby nie wyglądał jak przycisk do kliknięcia.
const SLOT_DEAD = "cursor-not-allowed bg-transparent text-sg-muted shadow-[inset_0_0_0_1px_#262629]";

export function FacilityTerm({
  o,
  days,
  dayIndex,
  party,
  error,
  actions,
}: {
  o: OrderView;
  days: DayInfo[];
  dayIndex: DayIndex;
  party: number;
  /** Komunikat po wygaśnięciu blokady / nieudanym holdzie — wracamy z nim do wyboru terminu. */
  error: string | null;
  actions: ResidentActions;
}) {
  // Każda zmiana terminu „konsumuje” stary komunikat błędu — dotyczył poprzedniego wyboru.
  const touch = () => {
    if (error) actions.clearOrderError();
  };

  return (
    <section id={TERM_ID} className="flex flex-col gap-[14px] px-[16px] pt-[28px]">
      <SectionTitle>Termin</SectionTitle>

      <div className="flex gap-[8px]">
        {days.map((d) => (
          <Chip
            key={d.index}
            fill
            on={d.index === dayIndex}
            onClick={() => {
              touch();
              actions.pickDay(d.index);
            }}
            className="whitespace-nowrap"
          >
            {d.chip}
          </Chip>
        ))}
      </div>

      {error ? (
        <p role="alert" className="m-0 text-[14px] text-sg-error">
          {error}
        </p>
      ) : null}

      {o.exclusive ? (
        <div className="flex flex-col gap-[6px]">
          {o.slotRows.map((s) => (
            <button
              key={s.startAt}
              type="button"
              disabled={s.blocked}
              aria-pressed={s.on}
              onClick={() => {
                touch();
                actions.tapSlot(s.startAt);
              }}
              className={cn(
                "flex h-[46px] items-center justify-between rounded-[8px] border-0 px-[14px] text-[15px]",
                s.on ? SLOT_ON : s.blocked ? SLOT_DEAD : SLOT_OFF,
              )}
            >
              <span className="font-[600]">{s.time}</span>
              <span className="text-[13px] font-[500]">{s.label}</span>
            </button>
          ))}
          <p className="m-0 mt-[8px] text-[14px] text-sg-text-2">{o.slotsHint}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-[14px]">
          <div className="grid grid-cols-[repeat(5,minmax(0,1fr))] gap-[6px]">
            {o.hourChips.map((t) => (
              <Chip
                key={t.startAt}
                size={58}
                on={t.on}
                onClick={() => {
                  touch();
                  actions.pickHour(t.hour);
                }}
              >
                <span className="text-[15px] font-[700]">{t.label}</span>
                <span className="text-[11px] font-[500] opacity-[0.8]">{t.left}</span>
              </Chip>
            ))}
          </div>
          {o.placesLine ? <p className="m-0 text-[14px] text-sg-text-2">{o.placesLine}</p> : null}
          {/* DEMO: 60/90 min — backend ma jedną sesję; czas wpływa tylko na wyświetlaną cenę (lib/demo/duration). */}
          <Segmented
            ariaLabel="Czas wejścia"
            options={o.durs.map((u) => ({ value: u.min, label: u.label }))}
            value={o.durs.find((u) => u.on)?.min ?? 60}
            onChange={(m) => actions.pickDuration(m)}
          />
        </div>
      )}

      <div className="flex items-center justify-between pt-[4px]">
        <div className="flex flex-col gap-[2px]">
          <span className="text-[16px] font-[600]">Liczba osób</span>
          <span className="text-[13px] text-sg-text-2">{o.peopleHint}</span>
        </div>
        {/* Limit egzekwujemy (prototyp tylko go wyświetlał): na wyłączność = pojemność sali/boiska lub 8 na torze.
            W trybie biletowym można przekroczyć wolne miejsca — wtedy stopka mówi „Za mało miejsc o …”. */}
        <Stepper
          value={party}
          min={1}
          max={o.partyMax}
          onChange={(n) => {
            touch();
            actions.setParty(n);
          }}
        />
      </div>
    </section>
  );
}
