"use client";

import { userMessage } from "@/lib/client";
import { useResident } from "../state/store";
import { ticketSections, type Tone, type TicketRow } from "../state/selectors";
import { BottomNav, NAV_H_CSS } from "../sheet/BottomNav";
import { SheetFooter } from "../sheet/SheetFooter";
import { Button } from "../ui/Button";
import { SkeletonRow } from "../ui/Skeleton";
import { cn } from "../../ui/cn";

// „Moje bilety” (template.html l. 447–477). W prototypie wiersze były na sztywno i otwierały
// nie ten bilet (np. Orlik otwierał furtkę Sali LO 103). Tu każdy wiersz pochodzi z GET /bookings
// i otwiera DOKŁADNIE swoją rezerwację: furtka dla wejść z furtką, kod QR dla pozostałych.
// Root z inset 0 i własnym tłem (jak w prototypie) przykrywa uchwyt arkusza — padding górny 64 px od krawędzi
// (--sg-top + 8: pod Dynamic Island w trybie standalone tyle, ile trzeba, w karcie Safari dokładnie 64).

// Tailwind widzi tylko pełne nazwy klas w kodzie, więc ton → klasa przez stałą mapę (nie `text-sg-${tone}`).
const TONE_CLASS: Record<Tone, string> = {
  text: "text-sg-text",
  "text-2": "text-sg-text-2",
  warn: "text-sg-warn",
  muted: "text-sg-muted",
  error: "text-sg-error",
};

/** Etykieta sekcji: "Teraz" bez marginesu (karta ma gap 10), listy z marginesem 2 px pod spodem. */
function SectionLabel({ children, list }: { children: string; list?: boolean }) {
  return <h2 className={cn("m-0 text-[13px] font-[500] text-sg-text-2", list && "mb-[2px]")}>{children}</h2>;
}

export function Tickets() {
  const { actions, data } = useResident();

  // Jedno miejsce decyzji „furtka czy QR” — selektor ustala `access` na podstawie typu wejścia obiektu.
  const open = (row: TicketRow) =>
    row.access === "gate" ? actions.openGate(row.bookingId) : actions.openTicket(row.bookingId);

  const loggedIn = Boolean(data.user);
  const sections = ticketSections(data, data.nowMs);
  // Pierwsze ładowanie (brak jakichkolwiek danych) → szkielet; przy odświeżeniu zostawiamy starą listę.
  const firstLoad = loggedIn && data.bookings === undefined && !data.bookingsError;

  return (
    <div className="absolute inset-0 flex flex-col bg-sg-canvas animate-[sg-fade_260ms_ease]">
      <div className="flex grow flex-col gap-[24px] overflow-y-auto px-[16px] pb-[12px] pt-[calc(var(--sg-top,56px)_+_8px)]">
        <h1 data-sg-focus tabIndex={-1} className="outline-none m-0 text-[34px] font-[800] leading-[1.05] tracking-[-0.035em]">Moje bilety</h1>

        {!loggedIn ? (
          // DEMO: prototyp nie ma tego stanu (zakładał zalogowanego); używamy stylu i logowania z Profilu.
          <div className="flex flex-col gap-[16px]">
            <p className="m-0 text-[15px] leading-[1.5] text-sg-text-2">
              Zaloguj się numerem telefonu, żeby kupować bilety i mieć je zawsze pod ręką. Obiekty możesz przeglądać bez konta.
            </p>
            <Button onClick={() => actions.loginFromProfile()}>Zaloguj się</Button>
          </div>
        ) : firstLoad ? (
          <div role="status" aria-label="Wczytujemy bilety" className="mx-[-12px] flex flex-col gap-[2px]">
            <SkeletonRow delayMs={0} titleW={150} metaW={200} />
            <SkeletonRow delayMs={140} titleW={128} metaW={180} />
          </div>
        ) : data.bookingsError && data.bookings === undefined ? (
          <div className="flex flex-col gap-[16px]">
            <p role="alert" className="m-0 text-[14px] font-[500] leading-[1.4] text-sg-error">
              {userMessage(data.bookingsError)}
            </p>
            <Button variant="secondary" onClick={() => data.refreshBookings()}>
              Spróbuj ponownie
            </Button>
          </div>
        ) : sections.empty ? (
          // Prototyp nie ma pustej listy — krótki tekst w stylu akapitu z Profilu.
          <p className="m-0 text-[15px] leading-[1.5] text-sg-text-2">Nie masz jeszcze biletów.</p>
        ) : (
          <>
            {sections.now.length > 0 && (
              <section className="flex flex-col gap-[10px]">
                <SectionLabel>Teraz</SectionLabel>
                {sections.now.map((row) => (
                  <div key={row.key} className="flex flex-col gap-[14px] rounded-[12px] bg-sg-surface p-[16px]">
                    <div className="flex flex-col gap-[4px]">
                      <span className="text-[22px] font-[700] tracking-[-0.02em]">{row.name}</span>
                      <span className="text-[14px] text-sg-text-2">{row.meta}</span>
                    </div>
                    {/* 52/16 zamiast 56/17 — w karcie przycisk jest celowo mniejszy (prototyp). */}
                    <Button size="md" onClick={() => open(row)}>
                      {row.cta}
                    </Button>
                  </div>
                ))}
              </section>
            )}

            {sections.upcoming.length > 0 && (
              <section className="flex flex-col">
                <SectionLabel list>Nadchodzące</SectionLabel>
                {sections.upcoming.map((row, i) => (
                  <button
                    key={row.key}
                    type="button"
                    onClick={() => open(row)}
                    className={cn(
                      "flex h-[64px] items-center gap-[12px] border-0 bg-transparent p-0 text-left text-sg-text",
                      // Linia tylko MIĘDZY wierszami — ostatni bez dolnej krawędzi.
                      i < sections.upcoming.length - 1 && "border-b border-solid border-sg-line",
                    )}
                  >
                    <span className="flex grow flex-col gap-[3px]">
                      <span className="text-[16px] font-[600]">{row.name}</span>
                      <span className="text-[13px] text-sg-text-2">{row.meta}</span>
                    </span>
                    <span className="text-[13px] text-sg-text-2">{row.tag}</span>
                  </button>
                ))}
              </section>
            )}

            {sections.history.length > 0 && (
              <section className="flex flex-col">
                <SectionLabel list>Historia</SectionLabel>
                {/* Historia jest tylko do odczytu (jak w prototypie) — zwykłe wiersze, nie przyciski. */}
                {sections.history.map((row, i) => (
                  <div
                    key={row.key}
                    className={cn(
                      "flex h-[56px] items-center gap-[12px]",
                      i < sections.history.length - 1 && "border-b border-solid border-sg-line",
                    )}
                  >
                    <span className="flex grow flex-col gap-[3px]">
                      <span className="text-[15px] font-[500] text-sg-text-2">{row.name}</span>
                      <span className="text-[13px] text-sg-text-2">{row.meta}</span>
                    </span>
                    <span className={cn("text-[13px]", TONE_CLASS[row.statusTone])}>{row.status}</span>
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </div>
      {/* Miejsce pod nawigacją: przewijana lista kończy się nad nią (nawigacja jest w slocie stopki). */}
      <div aria-hidden="true" className="shrink-0" style={{ height: NAV_H_CSS }} />
      <SheetFooter className="animate-[sg-fade_260ms_ease]">
        <BottomNav active="tickets" />
      </SheetFooter>
    </div>
  );
}
