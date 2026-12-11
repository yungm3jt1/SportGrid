"use client";

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { useServerCountdown } from "@/components/booking/useServerCountdown";
import { BLIK_DIGITS } from "@/lib/demo";
import { cn } from "../../ui/cn";
import { useResident } from "../state/store";
import { holdLabel, payView, PAY_CAPACITY_TEXT, PAY_FAILED_TEXT } from "../state/selectors";
import type { PayMethod } from "../state/types";
import { Button } from "../ui/Button";
import { Spinner } from "../ui/Spinner";
import { FADE_OUT, SLIDE_DOWN, useExitAnimation, usePresence } from "../ui/usePresence";
import { useModalFocus } from "./useModalFocus";
import { MODAL_BACKDROP_EXIT, MODAL_EXIT_MS, MODAL_SHEET_CLASS, MODAL_SHEET_STYLE } from "./modalSheet";

/** Długość holdu w backendzie (15 min) — pokazujemy ją, zanim serwer odpowie z holdExpiresAt. */
const HOLD_PLACEHOLDER_MS = 15 * 60 * 1000;

/**
 * Arkusz płatności. Cała maszyna stanów (metoda → BLIK → bank / karta → wynik) żyje w akcjach
 * store'u; tu tylko rysujemy krok z `payView` i przekazujemy kliknięcia.
 */
export function PaySheet() {
  const { state, actions, data } = useResident();
  const view = payView(state);
  const pay = state.pay;

  // Hooki przed `return null` — React wymaga tej samej kolejności hooków w każdym renderze.
  const rootRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLButtonElement>(null);
  const methodRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const titleId = useId();
  const blikId = useId();

  // Licznik liczony zegarem serwera (skewMs), bo hold wygasa według serwera, nie telefonu.
  const { remainingMs } = useServerCountdown(pay.holdExpiresAt, data.skewMs);
  const hold = holdLabel(pay.holdExpiresAt ? remainingMs : HOLD_PLACEHOLDER_MS);

  // closePay sam ignoruje Escape w trakcie płacenia (bank/processing) — jak zablokowane tło w prototypie.
  useModalFocus(view.open, rootRef, actions.closePay);

  // Fokus przy zmianie kroku idzie na sam arkusz (czytnik ogłosi dialog) — także w kroku BLIK:
  // pole z fokusem miałoby biały pierścień :focus-visible, którego prototyp w tym stanie nie pokazuje.
  // Kroki z listą metod grupujemy, żeby "Przetwarzamy płatność" nie zabierało fokusu z CTA.
  const focusKey = !view.open ? "closed" : view.stepBlik ? "blik" : view.stepBank ? "bank" : "list";
  useEffect(() => {
    if (focusKey === "closed") return;
    sheetRef.current?.focus({ preventScroll: true });
  }, [focusKey]);

  // Wyjście: arkusz zjeżdża (240 ms), tło gaśnie (200 ms); fokus wraca od razu (useModalFocus na `open`).
  const presence = usePresence(view.open, MODAL_EXIT_MS);
  useExitAnimation(sheetRef, presence.closing, SLIDE_DOWN, { duration: MODAL_EXIT_MS });
  useExitAnimation(backdropRef, presence.closing, FADE_OUT, MODAL_BACKDROP_EXIT);
  // Ostatnia otwarta treść — po zamknięciu stan płatności jest już wyczyszczony, a wyjeżdżać ma to, co było widać.
  const lastRef = useRef<ReactNode>(null);

  if (!presence.mounted) return null;
  // Zamykana kopia: `inert` + ukryta przed czytnikiem — fokus i role nie trafiają w wyjeżdżający arkusz.
  // Ta sama struktura drzewa co przy otwartym arkuszu, więc React nie montuje go od nowa (bez powtórki wjazdu).
  if (!view.open) return shell(lastRef.current, true);

  // Klawiatura w grupie radiowej (wzorzec ARIA): strzałki zmieniają wybór i przenoszą fokus.
  const onRadioKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = view.methods.length;
    const delta = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const next = ((i + delta + n) % n) as PayMethod;
    actions.pickMethod(next);
    methodRefs.current[next]?.focus();
  };

  const content: ReactNode = (
    <div ref={rootRef} className="absolute inset-0">
      {/* Tło też zamyka (jak w prototypie); transform-none — tło nie „ugina się” przy dotyku. */}
      <button
        ref={backdropRef}
        type="button"
        aria-label="Zamknij płatność"
        onClick={actions.closePay}
        className="absolute inset-0 h-full w-full border-0 bg-[rgba(0,0,0,0.6)] transform-none animate-[sg-in_260ms_ease_both]"
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={MODAL_SHEET_CLASS}
        style={MODAL_SHEET_STYLE}
      >
        <div className="flex flex-col gap-[4px]">
          <div className="flex items-baseline justify-between">
            <h2 id={titleId} className="m-0 text-[22px] font-[700] tracking-[-0.02em]">
              {view.title}
            </h2>
            {/* aria-live: kwota ogłaszana przy zmianie (kontrakt dostępności ARCH). */}
            <span aria-live="polite" className="text-[17px] font-[600]">
              {view.total}
            </span>
          </div>
          <span className="text-[13px] text-sg-text-2">
            {view.summary} · {hold}
          </span>
        </div>

        {view.stepMethod && (
          <div role="radiogroup" aria-label="Metoda płatności" className="flex flex-col animate-[sg-fade_240ms_ease]">
            {view.methods.map((m, i) => (
              <button
                key={m.label}
                ref={(el) => {
                  methodRefs.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={m.on}
                // Roving tabindex: Tab trafia tylko w zaznaczoną metodę, strzałki przechodzą dalej.
                tabIndex={m.on ? 0 : -1}
                onClick={() => actions.pickMethod(i as PayMethod)}
                onKeyDown={(e) => onRadioKey(e, i)}
                className="flex h-[56px] items-center justify-between border-x-0 border-t-0 border-b border-solid border-sg-line bg-transparent p-0 text-left text-sg-text"
              >
                <span className="flex flex-col gap-[2px]">
                  <span className="text-[16px] font-[500]">{m.label}</span>
                  <span className="text-[12px] text-sg-text-2">{m.sub}</span>
                </span>
                {/* Kropka radia: włączona = gruby biały pierścień 6 px, wyłączona = cienki szary 2 px. */}
                <span
                  aria-hidden="true"
                  className={cn(
                    "box-border size-[20px] rounded-full border-solid transition-[border] duration-[160ms] ease-[ease]",
                    m.on ? "border-[6px] border-sg-text" : "border-[2px] border-sg-radio",
                  )}
                />
              </button>
            ))}
          </div>
        )}

        {view.stepBlik && (
          <div className="flex flex-col gap-[10px] animate-[sg-fade_240ms_ease]">
            <label htmlFor={blikId} className="text-[15px] text-sg-text-2">
              Wpisz 6-cyfrowy kod BLIK z aplikacji banku
            </label>
            {/* Pole kontrolowane (prototyp: niekontrolowane — zostawiało w polu wpisane litery). */}
            <input
              id={blikId}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={BLIK_DIGITS}
              placeholder="000000"
              value={pay.blik}
              onChange={(e) => actions.setBlik(e.target.value)}
              // Enter = "Zapłać", gdy kod jest pełny (submitPay sam sprawdza długość).
              onKeyDown={(e) => {
                if (e.key === "Enter") actions.submitPay();
              }}
              className="h-[64px] rounded-[8px] border-0 bg-sg-canvas px-[16px] text-center font-sg-mono text-[28px] font-[600] tracking-[0.4em] text-sg-text shadow-[inset_0_0_0_1px_#3A3A3F] outline-offset-0"
            />
            {/* DEMO: płatność udawana (lib/demo/payment.ts); kod "000000" kończy się odmową. */}
            <span className="text-[13px] text-sg-text-2">
              Tryb demo: wpisz dowolne 6 cyfr. Żadna płatność nie zostanie wykonana.
            </span>
          </div>
        )}

        {view.stepBank && (
          <div
            role="status"
            className="flex flex-col items-center gap-[14px] pt-[10px] pb-[4px] text-center animate-[sg-fade_240ms_ease]"
          >
            <Spinner variant="large" />
            <span className="text-[17px] font-[600]">Potwierdź płatność w aplikacji banku</span>
            <span className="max-w-[300px] text-[14px] leading-[1.45] text-sg-text-2">
              Czekamy na potwierdzenie. Nie zamykaj tego ekranu.
            </span>
            {/* Pasek trwa dokładnie tyle, co czekanie na bank w akcjach (2400 ms). */}
            <span aria-hidden="true" className="flex h-[3px] w-full overflow-hidden rounded-[2px] bg-sg-line">
              <span className="w-full origin-left bg-sg-text animate-[sg-bar_2400ms_linear_both]" />
            </span>
          </div>
        )}

        {view.failed && (
          // Błąd sieci/serwera ma własny tekst z mapError; odmowa banku — tekst prototypu.
          <p role="alert" className="m-0 text-[14px] leading-[1.4] font-[500] text-sg-error">
            {pay.error ?? PAY_FAILED_TEXT}
          </p>
        )}

        {view.capacity && (
          <p role="alert" className="m-0 text-[14px] leading-[1.4] font-[500] text-sg-warn">
            {PAY_CAPACITY_TEXT}
          </p>
        )}

        {view.hasCta && (
          // W trakcie przetwarzania przycisk zostaje biały ze spinnerem (nie wyszarzony) — jak w prototypie;
          // podwójne kliknięcie i tak ignoruje submitPay.
          <Button busy={view.paying} disabled={view.off} onClick={actions.submitPay}>
            {view.label}
          </Button>
        )}
      </div>
    </div>
  );
  lastRef.current = content;
  return shell(content, false);
}

/** Stała otoczka modala: przy zamykaniu tylko przełącza `inert`, nie zmienia struktury drzewa. */
function shell(children: ReactNode, closing: boolean) {
  return (
    <div inert={closing} aria-hidden={closing || undefined} className={closing ? "pointer-events-none absolute inset-0" : "absolute inset-0"}>
      {children}
    </div>
  );
}
