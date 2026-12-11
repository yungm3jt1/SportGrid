"use client";

import { useRef } from "react";
import { useWakeLock } from "@/components/pwa/useWakeLock";
import { useResident } from "../state/store";
import { GATE_TAPPABLE, gateView, type GateButton, type GateView } from "../state/selectors";
import { Icon } from "../ui/Icon";
import { Spinner, useEssentialMotion } from "../ui/Spinner";
import { cn } from "../../ui/cn";

// Nakładka furtki (template.html linie 611–637). Cała logika stanów siedzi w selektorze gateView
// i w flows.gateOpen — tutaj tylko wygląd 1:1 z prototypu. Kolejność faz:
// ready → connecting (spinner) → opening (puls) → acked/open albo denied/offline.
// Sukces pokazujemy dopiero po ACK z backendu, a "Furtka otwarta" tylko przy czujniku OPEN.

// DEMO: brak numeru obsługi w API — przycisk "Zadzwoń do obsługi" pokazuje komunikat zamiast martwego kliknięcia.
const NO_PHONE_TEXT = "Numer obsługi będzie dostępny wkrótce";

/**
 * Skórki okrągłego przycisku (prototyp: g.btnStyle). Mapa statycznych klas, bo Tailwind
 * musi widzieć pełne nazwy klas w kodzie — nie składamy ich z kawałków w locie.
 */
const BTN_SKIN: Record<GateButton, string> = {
  white: "border-0 bg-sg-text text-sg-canvas cursor-pointer",
  busy: "border-0 bg-sg-surface text-sg-text cursor-progress",
  ghost: "border-2 border-solid border-sg-line-strong bg-transparent text-sg-text-2 cursor-not-allowed",
  denied: "border-2 border-solid border-sg-error bg-transparent text-sg-error cursor-pointer",
  offline: "border-0 bg-sg-surface text-sg-text cursor-pointer",
};

export function Gate() {
  const { state, actions, data } = useResident();
  const live = state.screen === "gate";
  // Przy zamykaniu (wyjazd w dół, ResidentApp) stan furtki jest już wyzerowany — pokazujemy ostatni widok,
  // żeby w trakcie wyjazdu nie mignął stan „gotowa”.
  const liveView = gateView(state, data, data.nowMs);
  const lastView = useRef(liveView);
  if (live) lastView.current = liveView;
  const view = live ? liveView : lastView.current;
  // Ekran nie gaśnie, gdy telefon trzymamy przy furtce (Screen Wake Lock; bez wsparcia — nic się nie dzieje).
  useWakeLock(live);

  return (
    <div className="absolute inset-0 box-border flex flex-col bg-sg-canvas px-[16px] pb-[max(22px,var(--sg-sab,0px))] pt-[var(--sg-top,56px)] animate-[sg-up_420ms_cubic-bezier(0.22,0.8,0.2,1)]">
      <div className="flex shrink-0 items-center justify-between">
        <button
          type="button"
          aria-label="Zamknij rezerwację"
          onClick={() => actions.closeOverlay()}
          className="ml-[-12px] flex h-[44px] w-[44px] items-center justify-center border-0 bg-transparent"
        >
          <Icon name="close" />
        </button>
        {/* Status bez tła "pigułki" — sam kolor z tonu (dynamiczny, więc inline). */}
        {view && (
          <span className="text-[13px] font-[600]" style={{ color: view.pillColor }}>
            {view.pill}
          </span>
        )}
      </div>

      {view ? <GateBody view={view} /> : <GateFallback />}
    </div>
  );
}

/** Właściwa treść, gdy rezerwacja jest już wczytana. */
function GateBody({ view }: { view: GateView }) {
  const { actions } = useResident();

  // Selektor mówi "disabled", ale dodatkowo pilnujemy listy faz, z których wolno nacisnąć —
  // ta sama lista chroni flows.gateOpen, więc UI i logika nie mogą się rozjechać.
  const disabled = view.disabled || !GATE_TAPPABLE.has(view.phase);
  const busy = view.spinning || view.pulsing;
  // Pierścień „łączę” i puls „otwieram” to wskaźniki postępu — przy ograniczonym ruchu pulsują łagodnie.
  const spinRef = useRef<HTMLSpanElement>(null);
  const pulseRef = useRef<HTMLSpanElement>(null);
  useEssentialMotion(spinRef, view.spinning);
  useEssentialMotion(pulseRef, view.pulsing);

  return (
    <>
      <h1 data-sg-focus tabIndex={-1} className="outline-none mb-[6px] mt-[4px] text-[34px] font-[800] leading-[1.05] tracking-[-0.035em]">{view.name}</h1>
      {/* Prawdziwy dzień ("Dziś"/"Jutro"/"Sob. 12.12") — prototyp miał tu na sztywno "Dziś". */}
      <span className="text-[14px] text-sg-text-2">{view.sub}</span>

      <div className="flex grow flex-col items-center justify-center gap-[28px]">
        <div className="relative flex h-[264px] w-[264px] items-center justify-center">
          {view.spinning && (
            <span
              ref={spinRef}
              aria-hidden="true"
              className="absolute inset-0 box-border rounded-full border-[3px] border-solid border-sg-line border-t-sg-text animate-[sg-spin_900ms_linear_infinite]"
            />
          )}
          {view.pulsing && (
            <span
              ref={pulseRef}
              aria-hidden="true"
              className="absolute inset-0 box-border rounded-full border-[3px] border-solid border-sg-text animate-[sg-pulse_1100ms_ease-out_infinite]"
            />
          )}
          <button
            type="button"
            disabled={disabled}
            aria-busy={busy || undefined}
            // Po ACK etykieta jest pusta (sam ptaszek) — czytnik ekranu dostaje wtedy nazwę z aria-label.
            aria-label={view.btnLabel ? undefined : "Otwórz furtkę ponownie"}
            onClick={() => actions.gateOpen()}
            className={cn(
              "flex h-[232px] w-[232px] flex-col items-center justify-center gap-[12px] rounded-full text-[24px] font-[700] leading-[1.15] tracking-[-0.02em]",
              // Prototyp nadpisywał globalne przejście tylko kolorami, przez co ugięcie .97 "skakało".
              // Dokładamy transform 120 ms z reguły .sg-app, a kolory zostają 220 ms jak w prototypie.
              "[transition:background_220ms_ease,color_220ms_ease,transform_120ms_ease]",
              BTN_SKIN[view.btn],
            )}
          >
            {view.icon === "lock" && <Icon name="lock" />}
            {view.icon === "check" && <Icon name="check" size={64} />}
            {view.icon === "stop" && <Icon name="stop" />}
            {/* Pusty span w prototypie dokładał 12 px odstępu i podnosił ptaszek nad środek — pomijamy go. */}
            {view.btnLabel && <span className="max-w-[180px] text-center">{view.btnLabel}</span>}
          </button>
        </div>

        {/* aria-live: zmiany fazy (Łączę → Polecenie wysłane → Furtka otwarta) czyta czytnik ekranu. */}
        <div role="status" aria-live="polite" className="flex h-[84px] flex-col items-center gap-[8px] text-center">
          <span className="text-[22px] font-[700] tracking-[-0.02em]">{view.title}</span>
          <span className="max-w-[320px] text-[15px] leading-[1.4] text-sg-text-2">{view.text}</span>
        </div>
      </div>

      <div className="flex shrink-0 gap-[8px]">
        {view.offline && (
          <button
            type="button"
            // DEMO: brak numeru obsługi w API — komunikat zamiast martwego przycisku.
            onClick={() => actions.showToast(NO_PHONE_TEXT)}
            className="h-[56px] flex-[1_1_0] rounded-[8px] border-0 bg-sg-text text-[16px] font-[600] text-sg-canvas"
          >
            Zadzwoń do obsługi
          </button>
        )}
        <button
          type="button"
          onClick={() => actions.showRoute()}
          className="h-[56px] flex-[1_1_0] rounded-[8px] border-0 bg-sg-surface-2 text-[16px] font-[600] text-sg-text"
        >
          Trasa do wejścia
        </button>
      </div>
    </>
  );
}

/**
 * Stan, którego prototyp nie miał: rezerwacje jeszcze się wczytują (wejście z linku),
 * nie udało się ich pobrać, albo rezerwacji nie ma na liście.
 */
function GateFallback() {
  const { data } = useResident();
  const failed = Boolean(data.bookingsError);
  // Katalog też musi być gotowy — inaczej gateView jest pusty tylko chwilowo, a nie z braku rezerwacji.
  const missing = !failed && !data.bookingsLoading && data.bookings !== undefined && data.catalog !== undefined;

  return (
    <div className="flex grow flex-col items-center justify-center gap-[16px] text-center">
      {failed || missing ? (
        <>
          <p role="alert" className="m-0 max-w-[320px] text-[15px] leading-[1.4] text-sg-text-2">
            {failed ? "Nie udało się wczytać rezerwacji." : "Nie znaleziono tej rezerwacji."}
          </p>
          {failed && (
            <button
              type="button"
              onClick={() => data.refreshBookings()}
              className="h-[44px] border-0 bg-transparent text-[15px] font-[600] text-sg-text"
            >
              Spróbuj ponownie
            </button>
          )}
        </>
      ) : (
        <div role="status" aria-live="polite" className="flex flex-col items-center gap-[16px]">
          <Spinner variant="large" />
          <span className="text-[15px] text-sg-text-2">Wczytuję rezerwację</span>
        </div>
      )}
    </div>
  );
}
