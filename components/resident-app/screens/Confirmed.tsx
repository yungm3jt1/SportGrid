"use client";

import { useResident } from "../state/store";
import { confirmedView } from "../state/selectors";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { SheetFooter } from "../sheet/SheetFooter";

// Ekran „Bilet kupiony” / „Rezerwacja potwierdzona” (template.html l. 428–445).
// Kolejność animacji opowiada historię sukcesu: najpierw wyskakuje białe kółko (sg-pop 420 ms, start 80 ms),
// potem rysuje się w nim ptaszek (sg-check 380 ms, start 380 ms — czyli gdy kółko już prawie stoi),
// a na końcu kolejno wjeżdżają wiersze podsumowania (sg-fade 360 ms co 70 ms od 420 ms).
// Root ma inset 0 i własne tło (jak w prototypie), więc przykrywa ozdobny uchwyt arkusza —
// stąd padding górny 96 px liczony od krawędzi ekranu, a nie od uchwytu.

/** Opóźnienie n-tego wiersza: 420, 490, 560, 630 ms (wartości z prototypu). */
const rowDelay = (n: number) => 420 + n * 70;

export function Confirmed() {
  const { state, actions, data } = useResident();
  const view = confirmedView(state, data);

  return (
    <div className="absolute inset-0 flex flex-col bg-sg-canvas animate-[sg-fade_320ms_ease]">
      <div className="flex grow flex-col px-[16px] pt-[96px]">
        {view && (
          <>
            <span className="flex size-[56px] items-center justify-center rounded-full bg-sg-text text-sg-canvas animate-[sg-pop_420ms_cubic-bezier(0.22,0.8,0.2,1)_80ms_both]">
              {/* stroke-dasharray 40 = długość ścieżki ptaszka; sg-check przesuwa dashoffset 40 → 0 („rysowanie”). */}
              <Icon
                name="check"
                size={28}
                pathProps={{ strokeDasharray: 40, className: "animate-[sg-check_380ms_ease-out_380ms_both]" }}
              />
            </span>
            <h1 data-sg-focus tabIndex={-1} className="outline-none mb-[8px] mt-[22px] text-[34px] font-[800] leading-[1.05] tracking-[-0.035em]">{view.title}</h1>
            <p className="mb-[20px] mt-0 text-[15px] leading-[1.5] text-sg-text-2">{view.text}</p>
            <dl className="m-0 flex flex-col">
              {/* box-content: w prototypie 48 px to wysokość treści, a 1 px linii dochodzi z góry (wiersz = 49 px). */}
              {view.rows.map(([k, v], n) => (
                <div
                  key={k}
                  className="box-content flex h-[48px] items-center justify-between border-t border-sg-line text-[15px]"
                  // Opóźnienie zależy od indeksu wiersza, więc jedyna wartość inline.
                  style={{ animation: `sg-fade 360ms ease ${rowDelay(n)}ms both` }}
                >
                  <dt className="text-sg-text-2">{k}</dt>
                  <dd className="m-0 font-[600]">{v}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </div>
      {/* Przyciski w slocie stopki (przy dolnej krawędzi w trakcie wjazdu arkusza); treść wyżej się nie przewija,
          więc nie potrzebuje rezerwy miejsca. Dół rośnie do wstawki paska Home. */}
      <SheetFooter className="flex flex-col gap-[6px] bg-sg-canvas px-[16px] pb-[max(22px,var(--sg-sab,0px))] pt-[14px] animate-[sg-fade_320ms_ease]">
        {/* Bez zamówienia (np. odświeżenie strony z ?s=confirmed) nie ma czego pokazać — zostaje tylko powrót. */}
        {view && <Button onClick={() => actions.openAccess()}>{view.accessCta}</Button>}
        <Button variant="text" onClick={() => actions.goHome()}>
          Wróć do mapy
        </Button>
      </SheetFooter>
    </div>
  );
}
