"use client";

import { useServerCountdown } from "@/components/booking/useServerCountdown";
import { holdLabel, type OrderView } from "../../state/selectors";
import type { ResidentActions } from "../../state/store";
import { Button } from "../../ui/Button";

// Wysokości stopki z prototypu (`footH`): 147 px, a z przyciskiem toru 205 px (+14 odstępu +44 przycisk).
// Lista nad stopką kończy się dokładnie tyle nad dołem, więc ostatnia sekcja nie chowa się pod stopką.
// Na iPhonie z paskiem Home dół stopki rośnie do wstawki (34 px zamiast 22) — footerBottomCss dolicza różnicę.
export const FOOTER_H = 147;
export const FOOTER_H_LANE = 205;
// Linia z licznikiem blokady (13 px × 18 px wiersza + 2 px odstępu) — dodatek względem prototypu.
export const HOLD_LINE_H = 20;

/** Wysokość stopki do `bottom` przewijanej listy — liczona z tych samych warunków, co render stopki. */
export function footerHeight(o: OrderView, holding: boolean): number {
  return (o.hasLane ? FOOTER_H_LANE : FOOTER_H) + (holding ? HOLD_LINE_H : 0);
}

/** `bottom` przewijanej listy jako CSS: wysokość stopki + nadwyżka wstawki paska Home ponad 22 px prototypu. */
export function footerBottomCss(o: OrderView, holding: boolean): string {
  return `calc(${footerHeight(o, holding)}px + max(0px, var(--sg-sab, 0px) - 22px))`;
}

/**
 * Stopka przyklejona do dołu: kwota, CTA i (na basenie) przełącznik toru.
 * `holdExpiresAt` — gdy serwer trzyma już miejsca (hold założony), pokazujemy odliczanie zegarem serwera.
 */
export function FacilityFooter({
  o,
  holdExpiresAt,
  skewMs,
  actions,
}: {
  o: OrderView;
  holdExpiresAt: string | null;
  skewMs: number;
  actions: ResidentActions;
}) {
  // Licznik informacyjny: o wygaśnięciu i tak decyduje serwer (410 HOLD_EXPIRED → store wraca do terminu).
  const { remainingMs } = useServerCountdown(holdExpiresAt, skewMs);

  return (
    // Renderowana w slocie stopki arkusza (SheetFooter w Facility) — sama się nie pozycjonuje.
    <div className="flex flex-col gap-[14px] border-t border-sg-line bg-sg-canvas px-[16px] pb-[max(22px,var(--sg-sab,0px))] pt-[14px]">
      <div className="flex items-baseline justify-between">
        <span className="flex flex-col gap-[2px]">
          <span className="text-[15px] text-sg-text-2">{o.totalLabel}</span>
          {holdExpiresAt ? (
            // role="timer" bez aria-live: czytnik nie powinien ogłaszać każdej sekundy.
            <span role="timer" className="text-[13px] leading-[18px] text-sg-text-2">
              {holdLabel(remainingMs)}
            </span>
          ) : null}
        </span>
        {/* aria-live: zmiana osób/terminu zmienia kwotę — czytnik ją ogłosi, bez przenoszenia fokusu. */}
        <span aria-live="polite" className="text-[28px] font-[700] tracking-[-0.025em]">
          {o.total}
        </span>
      </div>
      {/* `disabled` tylko gdy zamówienie jest niemożliwe (za dużo osób / brak terminu).
          Podczas "Rezerwujemy" przycisk zostaje aktywny wizualnie, a startOrder ignoruje kliknięcia — jak w prototypie. */}
      <Button disabled={o.ctaOff} busy={o.freeBusy} onClick={() => actions.startOrder()}>
        {o.cta}
      </Button>
      {o.hasLane ? (
        // DEMO: tor na wyłączność (lib/demo/lane) — pod spodem hold sesji basenu z partySize.
        <Button variant="text" onClick={() => actions.toggleLane()}>
          {o.laneLabel}
        </Button>
      ) : null}
    </div>
  );
}
