"use client";

import { useResident } from "../state/store";
import { Icon, type IconName } from "../ui/Icon";
import { cn } from "../../ui/cn";

// Dolna nawigacja z prototypu: 76 px (6 u góry + przyciski 50 + 20 na pasek gestów), linia #262629 u góry.
// Renderują ją same ekrany (Home, Tickets, Profile) przez SheetFooter — w prototypie jest częścią
// każdego z tych ekranów, a nie stałym elementem ramy; slot stopki tylko trzyma ją przy dolnej krawędzi.
// Na iPhonie z paskiem Home (34 px) NIE dokładamy całej wstawki: przyciski (50 px) i tak kończą się
// nad wskaźnikiem Home, który zajmuje tylko dolne ~13 px. Pełne 34 px podnosiło pasek do 90 px
// i wyglądało „za wysoko” w PWA. Jak natywny pasek kart iOS: wchodzimy częściowo w strefę wstawki.

/** Dolny odstęp: 20 px w karcie Safari, w PWA wstawka minus 14 px (34 → 20), nigdy mniej niż 20 px. */
const NAV_PAD_B_CSS = "max(20px, calc(var(--sg-sab, 0px) - 14px))";

/** Wysokość nawigacji jako CSS — ekrany z przewijaną treścią zostawiają pod nią dokładnie tyle miejsca. */
export const NAV_H_CSS = `calc(56px + ${NAV_PAD_B_CSS})`;

export type NavTab = "home" | "tickets" | "profile";

const TABS: { id: NavTab; label: string; icon: IconName }[] = [
  { id: "home", label: "Odkrywaj", icon: "nav-discover" },
  { id: "tickets", label: "Moje bilety", icon: "nav-tickets" },
  { id: "profile", label: "Profil", icon: "nav-profile" },
];

export function BottomNav({ active, className }: { active: NavTab; className?: string }) {
  const { actions } = useResident();
  const go: Record<NavTab, () => void> = {
    home: () => actions.goHome(),
    tickets: () => actions.openTickets(),
    profile: () => actions.openProfile(),
  };
  return (
    <nav
      aria-label="Główna nawigacja"
      style={{ height: NAV_H_CSS, paddingBottom: NAV_PAD_B_CSS }}
      className={cn(
        "box-border grid shrink-0 grid-cols-[repeat(3,minmax(0,1fr))] gap-0 border-t border-sg-line bg-sg-canvas px-[12px] pt-[6px]",
        className,
      )}
    >
      {TABS.map((t) => {
        const on = t.id === active;
        return (
          <button
            key={t.id}
            type="button"
            // aria-current mówi czytnikowi, na której karcie jesteśmy — kolor to tylko wskazówka wzrokowa.
            aria-current={on ? "page" : undefined}
            onClick={go[t.id]}
            className={cn(
              "flex h-[50px] flex-col items-center justify-center gap-[4px] border-0 bg-transparent text-[11px]",
              on ? "font-[600] text-sg-text" : "font-[500] text-sg-text-2",
            )}
          >
            <Icon name={t.icon} />
            {t.label}
          </button>
        );
      })}
    </nav>
  );
}
