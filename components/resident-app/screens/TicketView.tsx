"use client";

import { useRef } from "react";
import { userMessage } from "@/lib/client";
import { useWakeLock } from "@/components/pwa/useWakeLock";
import { useResident } from "../state/store";
import { ticketView } from "../state/selectors";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { QrCode } from "../ui/QrCode";
import { SkeletonBar } from "../ui/Skeleton";
import { Spinner } from "../ui/Spinner";
import { cn } from "../../ui/cn";

// Nakładka biletu z kodem QR (template.html l. 582–609). Wjeżdża z dołu (sg-up 420 ms) nad całą aplikacją.
// Wygląd 1:1 z prototypu, ale dane prawdziwe: nazwa, data, godziny i osoby z rezerwacji,
// kod z GET /bookings/:id/ticket, a „Ważny od … do …” z validFrom/validUntil serwera
// (prototyp liczył to z godziny startu; serwer jest jedynym źródłem prawdy o oknie wejścia).

/**
 * Plakietka statusu. Prototyp zna tylko „Aktywny” (biała). Dla biletów przed oknem wejścia, po czasie
 * i anulowanych używamy obrysu zamiast wypełnienia, żeby z daleka było widać, że bilet nie jest ważny.
 */
function StatusBadge({ status, active }: { status: string; active: boolean }) {
  return (
    <span
      className={cn(
        "flex h-[26px] items-center rounded-[13px] px-[10px] text-[12px] font-[600]",
        active
          ? "bg-sg-text text-sg-canvas"
          : cn(
              "bg-transparent shadow-[inset_0_0_0_1px_#3A3A3F]",
              status === "Anulowany" ? "text-sg-error" : "text-sg-text-2",
            ),
      )}
    >
      {status}
    </span>
  );
}

/** Para „etykieta / wartość” w wierszu Data · Godzina · Osoby. */
function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-[3px]">
      <dt className="text-[12px] text-sg-text-2">{label}</dt>
      <dd className="m-0 text-[16px] font-[600]">{value}</dd>
    </div>
  );
}

export function TicketView() {
  const { state, actions, data } = useResident();
  const live = state.screen === "ticket";
  // W trakcie wyjazdu (zamknięcie, ResidentApp) zostaje ostatni widok biletu.
  const liveTv = ticketView(state, data, data.nowMs);
  const lastTv = useRef(liveTv);
  if (live) lastTv.current = liveTv;
  const tv = live ? liveTv : lastTv.current;
  // Kod QR skanuje pracownik — ekran nie może zgasnąć w kolejce (Screen Wake Lock).
  useWakeLock(live);

  return (
    // Nakładka nie ma nagłówka h1 — po otwarciu fokus trafia na jej kontener (data-sg-focus, patrz ResidentApp).
    <div
      role="region"
      aria-label="Bilet"
      data-sg-focus
      tabIndex={-1}
      className="absolute inset-0 box-border flex flex-col gap-[14px] bg-sg-canvas px-[20px] pb-[max(30px,var(--sg-sab,0px))] pt-[var(--sg-top,56px)] outline-none animate-[sg-up_420ms_cubic-bezier(0.22,0.8,0.2,1)]"
    >
      <div className="flex shrink-0 items-center justify-between">
        {/* margin -10 px wyrównuje samą ikonę X do marginesu 20 px, a cel dotyku zostaje 44×44. */}
        <button
          type="button"
          aria-label="Zamknij bilet"
          onClick={() => actions.closeOverlay()}
          className="ml-[-10px] flex size-[44px] items-center justify-center border-0 bg-transparent"
        >
          <Icon name="close" size={20} />
        </button>
        <span className="text-[14px] font-[700] tracking-[0.1em]">SPORTGRID</span>
        {/* Rozpórka 34 px (= 44 − 10) optycznie centruje logo między krawędziami. */}
        <span className="w-[34px]" />
      </div>

      {!tv ? (
        // Rezerwacje jeszcze się wczytują (np. wejście z linku ?s=ticket&b=…).
        data.bookingsError ? (
          <div className="flex grow flex-col gap-[16px]">
            <p role="alert" className="m-0 text-[14px] font-[500] leading-[1.4] text-sg-error">
              {userMessage(data.bookingsError)}
            </p>
            <Button variant="secondary" onClick={() => data.refreshBookings()}>
              Spróbuj ponownie
            </Button>
          </div>
        ) : (
          <div role="status" className="flex grow items-center justify-center gap-[10px] text-[14px] text-sg-text-2">
            <Spinner variant="on-dark" />
            Wczytujemy bilet
          </div>
        )
      ) : (
        <>
          {/* Karta bez overflow:hidden — kółka perforacji w kolorze tła wystają poza krawędź i udają wycięcia. */}
          <div className="flex flex-col rounded-[20px] bg-sg-surface-2">
            <div className="flex flex-col gap-[14px] px-[22px] pb-[16px] pt-[20px]">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-[500] text-sg-text-2">{tv.type}</span>
                <StatusBadge status={tv.status} active={tv.active} />
              </div>
              <span className="text-[28px] font-[700] leading-[1.1] tracking-[-0.025em]">{tv.name}</span>
              <dl className="m-0 flex gap-[22px] whitespace-nowrap">
                <Fact label="Data" value={tv.date} />
                <Fact label="Godzina" value={tv.range} />
                <Fact label="Osoby" value={tv.people} />
              </dl>
            </div>

            {/* Perforacja: przerywana linia 2 px między dwoma „wycięciami” Ø20 na krawędziach karty. */}
            <div aria-hidden="true" className="relative h-[20px]">
              <div className="absolute left-[22px] right-[22px] top-[9px] border-t-2 border-dashed border-sg-line-strong" />
              <div className="absolute left-[-10px] top-0 size-[20px] rounded-full bg-sg-canvas" />
              <div className="absolute right-[-10px] top-0 size-[20px] rounded-full bg-sg-canvas" />
            </div>

            <div className="flex flex-col items-center gap-[12px] px-[22px] pb-[22px] pt-[12px]">
              {tv.code ? (
                // Nieważny bilet (po czasie / anulowany) przygaszamy, żeby pracownik przy wejściu nie wziął go za aktywny.
                // Bilet „Nadchodzący” jest ważny, tylko jeszcze przed oknem wejścia — kod zostaje pełny.
                <QrCode value={tv.code} className={cn(!tv.active && tv.status !== "Nadchodzący" && "opacity-[0.35]")} />
              ) : tv.codeError ? (
                <div className="flex size-[216px] flex-col items-center justify-center gap-[12px] rounded-[16px] bg-[#FFFFFF] px-[16px] text-center">
                  <span role="alert" className="text-[13px] text-sg-canvas">
                    {userMessage(tv.codeError)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void data.loadTicket(tv.bookingId).catch(() => undefined)}
                    className="h-[44px] rounded-[8px] border-0 bg-sg-canvas px-[16px] text-[15px] font-[600] text-sg-text focus-visible:outline-sg-canvas"
                  >
                    Spróbuj ponownie
                  </button>
                </div>
              ) : (
                // Kod jeszcze z serwera nie przyszedł — to samo białe pole z pulsującym zastępnikiem co w QrCode.
                <div className="flex size-[216px] items-center justify-center rounded-[16px] bg-[#FFFFFF]">
                  <span
                    role="status"
                    aria-label="Wczytujemy kod biletu"
                    className="size-[184px] rounded-[4px] bg-[#EDEDED] animate-[sg-skel_1100ms_ease-in-out_infinite]"
                  />
                </div>
              )}
              {/* Kod tekstowy: monospace + szerokie odstępy, żeby dało się go przepisać/odczytać na głos. */}
              {tv.code ? (
                <span className="font-sg-mono text-[17px] font-[600] tracking-[0.12em]">
                  {tv.code}
                </span>
              ) : (
                <SkeletonBar width={150} height={20} />
              )}
              <span className="text-[13px] text-sg-text-2">{tv.valid}</span>
            </div>
          </div>

          <p className="m-0 grow text-center text-[14px] leading-[1.45] text-sg-text-2">
            Pokaż kod pracownikowi przy wejściu. Kod działa jeden raz dla całej grupy.
          </p>
          <Button className="shrink-0" onClick={() => actions.showRoute()}>
            Pokaż trasę
          </Button>
        </>
      )}
    </div>
  );
}
