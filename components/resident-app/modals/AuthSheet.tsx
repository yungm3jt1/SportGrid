"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { CODE_DIGITS, PHONE_DIGITS } from "@/lib/demo";
import { useResident } from "../state/store";
import { authView } from "../state/selectors";
import { Button } from "../ui/Button";
import { Spinner } from "../ui/Spinner";
import { FADE_OUT, SLIDE_DOWN, useExitAnimation, usePresence } from "../ui/usePresence";
import { useModalFocus } from "./useModalFocus";
import { MODAL_BACKDROP_EXIT, MODAL_EXIT_MS, MODAL_SHEET_CLASS, MODAL_SHEET_STYLE } from "./modalSheet";

// DEMO: logowanie SMS jest udawane (lib/demo/auth.ts) — dowolny numer i kod logują na konto z seeda.

/** "600100200" → "600 100 200" — wpisywany numer wygląda jak placeholder (stąd maxLength 11 w prototypie). */
function groupPhone(digits: string): string {
  return digits.replace(/(\d{3})(?=\d)/g, "$1 ");
}

/**
 * Arkusz logowania numerem telefonu. Kroki i czasy (800 ms wysyłki, 900 ms weryfikacji)
 * prowadzą akcje store'u; po sukcesie akcja sama czyta AKTUALNY stan i kontynuuje
 * zamówienie (then="order") albo zostaje na profilu (then="profile").
 */
export function AuthSheet() {
  const { state, actions } = useResident();
  const view = authView(state);
  const auth = state.auth;

  const rootRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLButtonElement>(null);
  const phoneTitleId = useId();
  const codeTitleId = useId();

  // closeAuth sam odmawia w trakcie wysyłania/sprawdzania (jak zablokowane tło w prototypie).
  useModalFocus(view.open, rootRef, actions.closeAuth);

  // Fokus przy otwarciu i zmianie kroku idzie na sam arkusz (czytnik ogłosi dialog), a nie na pole:
  // pole z fokusem pokazuje biały pierścień :focus-visible, którego prototyp w tym stanie nie ma
  // (prototyp nie ustawiał fokusu wcale). Pierścień pojawia się dopiero, gdy użytkownik wejdzie w pole.
  const focusKey = !view.open ? "closed" : view.codeStep ? "code" : "phone";
  useEffect(() => {
    if (focusKey === "closed") return;
    sheetRef.current?.focus({ preventScroll: true });
  }, [focusKey]);

  // Wyjście: arkusz zjeżdża (240 ms), tło gaśnie (200 ms); fokus wraca od razu (useModalFocus na `open`).
  const presence = usePresence(view.open, MODAL_EXIT_MS);
  useExitAnimation(sheetRef, presence.closing, SLIDE_DOWN, { duration: MODAL_EXIT_MS });
  useExitAnimation(backdropRef, presence.closing, FADE_OUT, MODAL_BACKDROP_EXIT);
  // Ostatnia otwarta treść — po zamknięciu krok logowania jest już „none”, a wyjeżdżać ma to, co było widać.
  const lastRef = useRef<ReactNode>(null);

  if (!presence.mounted) return null;
  // Zamykana kopia: `inert` + ukryta przed czytnikiem — fokus i role nie trafiają w wyjeżdżający arkusz.
  // Ta sama struktura drzewa co przy otwartym arkuszu, więc React nie montuje go od nowa (bez powtórki wjazdu).
  if (!view.open) return shell(lastRef.current, true);

  const content: ReactNode = (
    <div ref={rootRef} className="absolute inset-0">
      <button
        ref={backdropRef}
        type="button"
        aria-label="Zamknij logowanie"
        onClick={actions.closeAuth}
        className="absolute inset-0 h-full w-full border-0 bg-[rgba(0,0,0,0.6)] transform-none animate-[sg-in_260ms_ease_both]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={view.codeStep ? codeTitleId : phoneTitleId}
        ref={sheetRef}
        tabIndex={-1}
        className={MODAL_SHEET_CLASS}
        style={MODAL_SHEET_STYLE}
      >
        {view.phoneStep && (
          <form
            // <form>: Enter w polu numeru = "Wyślij kod" (prototyp miał tylko przycisk).
            onSubmit={(e) => {
              e.preventDefault();
              actions.sendCode();
            }}
            className="flex flex-col gap-[16px] animate-[sg-fade_240ms_ease]"
          >
            <div className="flex flex-col gap-[6px]">
              <h2 id={phoneTitleId} className="m-0 text-[22px] font-[700] tracking-[-0.02em]">
                Podaj numer telefonu
              </h2>
              <span className="text-[14px] leading-[1.45] text-sg-text-2">
                Wyślemy SMS z kodem. Konto powstanie przy pierwszym logowaniu.
              </span>
            </div>
            {/* Pole ma outline: none (prototyp), więc fokus klawiatury pokazuje cała ramka (poprawka a11y). */}
            <label className="flex h-[60px] items-center gap-[12px] rounded-[8px] bg-sg-canvas px-[16px] shadow-[inset_0_0_0_1px_#3A3A3F] has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-sg-text">
              <span className="text-[20px] font-[600] text-sg-text-2">+48</span>
              {/* px 2 / py 1 = domyślny padding pola w przeglądarce, którego prototyp nie zerował (preflight Tailwinda zeruje). */}
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="off"
                maxLength={11}
                aria-label="Numer telefonu"
                placeholder="600 100 200"
                value={groupPhone(auth.phone)}
                onChange={(e) => actions.setPhone(e.target.value)}
                readOnly={view.sending}
                className="h-[56px] min-w-0 grow border-0 bg-transparent px-[2px] py-[1px] font-[inherit] text-[20px] font-[600] tracking-[0.04em] text-sg-text outline-none"
              />
            </label>
            <span className="text-[13px] text-sg-text-2">Tryb demo: wpisz dowolne 9 cyfr, SMS nie zostanie wysłany.</span>
            {/* Podczas wysyłania przycisk zostaje BIAŁY ze spinnerem, więc nie dajemy mu `disabled`
                (Button by go wyszarzył) — tylko aria-disabled; drugie kliknięcie i tak ignoruje sendCode. */}
            <Button
              type="submit"
              busy={view.sending}
              disabled={auth.phone.length !== PHONE_DIGITS}
              aria-disabled={view.phoneOff || undefined}
            >
              {view.phoneCta}
            </Button>
          </form>
        )}

        {view.codeStep && (
          <div className="flex flex-col gap-[16px] animate-[sg-fade_240ms_ease]">
            <div className="flex flex-col gap-[6px]">
              <h2 id={codeTitleId} className="m-0 text-[22px] font-[700] tracking-[-0.02em]">
                Wpisz kod z SMS-a
              </h2>
              <span className="text-[14px] leading-[1.45] text-sg-text-2">
                Wysłaliśmy 4 cyfry na numer {view.phonePretty}.
              </span>
            </div>
            {/* Brak przycisku "Zaloguj": czwarta cyfra sama uruchamia weryfikację (setCode). */}
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={CODE_DIGITS}
              aria-label="Kod z SMS-a"
              placeholder="0000"
              value={auth.code}
              onChange={(e) => actions.setCode(e.target.value)}
              readOnly={view.verifying}
              className="h-[64px] rounded-[8px] border-0 bg-sg-canvas px-[16px] text-center font-sg-mono text-[28px] font-[600] tracking-[0.6em] text-sg-text shadow-[inset_0_0_0_1px_#3A3A3F] outline-offset-0"
            />
            <div role="status" className="flex h-[24px] items-center justify-center gap-[10px] text-[14px] text-sg-text-2">
              {view.verifying && <Spinner variant="on-dark" />}
              {view.codeHint}
            </div>
            {/* Błąd logowania demo (np. brak sieci) — prototyp nie miał tego stanu; styl jak błąd płatności. */}
            {auth.error && (
              <p role="alert" className="m-0 text-[14px] leading-[1.4] font-[500] text-sg-error">
                {auth.error}
              </p>
            )}
            <Button variant="text" onClick={actions.backToPhone}>
              Zmień numer
            </Button>
          </div>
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
