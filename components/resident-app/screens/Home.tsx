"use client";

import { useResident } from "../state/store";
import { QUICK_ACTIVITIES } from "../state/selectors";
import { BottomNav } from "../sheet/BottomNav";
import { SheetFooter } from "../sheet/SheetFooter";
import { Chip } from "../ui/Chip";

// Ekran startowy w niskim arkuszu (186 px = grabber 18 + blok z chipami + nawigacja 76).
// Mapa nad arkuszem jest głównym widokiem, więc tu tylko skrót: jedno pytanie i cztery
// najczęstsze aktywności — tap od razu uruchamia wyszukiwanie z bieżącymi filtrami
// (dzień, godzina, liczba osób), bez przechodzenia przez formularz.

export function Home() {
  const { actions } = useResident();

  return (
    <div className="absolute inset-[18px_0_0_0] flex flex-col animate-[sg-fade_260ms_ease]">
      <div className="flex flex-col gap-[10px] px-[16px] pb-[16px] pt-[2px]">
        <span className="text-[13px] font-[500] text-sg-text-2">Co chcesz robić?</span>
        {/* overflow hidden, nie scroll: jak w prototypie ostatni chip jest ucięty krawędzią —
            to sygnał „jest więcej”, a pełna lista czeka w wyszukiwarce.
            py/pl 4 px skompensowane ujemnym marginesem: miejsce na obrys fokusu (2 + 2 px), żeby go nie ucinać;
            prawa krawędź zostaje bez zmian, więc ostatni chip jest ucięty dokładnie jak w prototypie. */}
        <div className="-my-[4px] -ml-[4px] flex gap-[8px] overflow-hidden py-[4px] pl-[4px]">
          {QUICK_ACTIVITIES.map((a) => (
            // Chip bez `on` → zwykły przycisk (bez aria-pressed): to akcja, nie przełącznik.
            <Chip key={a.id} size={40} onClick={() => actions.quickSearch(a.id)}>
              {a.label}
            </Chip>
          ))}
        </div>
      </div>
      {/* Nawigacja w slocie stopki — stoi przy dolnej krawędzi także w trakcie ruchu arkusza. */}
      <SheetFooter className="animate-[sg-fade_260ms_ease]">
        <BottomNav active="home" />
      </SheetFooter>
    </div>
  );
}
