import type { ReactNode, SVGProps } from "react";

// Ikony skopiowane 1:1 z prototypu (template.html): ten sam viewBox, grubość kreski i ścieżki.
// Rozmiar w px to rozmiar z prototypu dla danego miejsca — dlatego każda ikona ma swój domyślny.
// Zawsze aria-hidden: znaczenie niesie etykieta przycisku (aria-label) albo tekst obok.

export type IconName =
  | "search"
  | "back"
  | "locate"
  | "chevron"
  | "close"
  | "check"
  | "lock"
  | "stop"
  | "nav-discover"
  | "nav-tickets"
  | "nav-profile";

interface IconDef {
  size: number;
  viewBox: string;
  /** Atrybuty kreski — różnią się między ikonami (np. "locate" nie ma zaokrąglonych końców). */
  stroke: { width: number; cap?: "round"; join?: "round"; color?: string };
  body: ReactNode;
}

const ICONS: Record<IconName, IconDef> = {
  // Lupa w przycisku wyszukiwania na mapie.
  search: {
    size: 18,
    viewBox: "0 0 20 20",
    stroke: { width: 2, cap: "round" },
    body: (
      <>
        <circle cx="9" cy="9" r="5.5" />
        <path d="M13.2 13.2L17 17" />
      </>
    ),
  },
  // Strzałka „wstecz” (wyszukiwarka, pasek wyników, nagłówek obiektu).
  back: {
    size: 20,
    viewBox: "0 0 20 20",
    stroke: { width: 2, cap: "round", join: "round" },
    body: <path d="M11.5 4l-6 6 6 6M5.5 10H17" />,
  },
  // Strzałka nawigacji — przycisk „Pokaż moją lokalizację”.
  locate: {
    size: 18,
    viewBox: "0 0 20 20",
    stroke: { width: 2, join: "round" },
    body: <path d="M16.5 3.5L3.5 9l5.5 2 2 5.5z" />,
  },
  chevron: {
    size: 16,
    viewBox: "0 0 16 16",
    stroke: { width: 2, cap: "round", join: "round" },
    body: <path d="M6 3l5 5-5 5" />,
  },
  // Krzyżyk zamykania biletu/furtki — w prototypie kolor wpisany na sztywno (#F5F5F5), nie currentColor.
  close: {
    size: 20,
    viewBox: "0 0 22 22",
    stroke: { width: 2.2, cap: "round", color: "#F5F5F5" },
    body: <path d="M5 5l12 12M17 5L5 17" />,
  },
  // Ptaszek: 28 px w odznace „potwierdzone”, 64 px w furtce (podaj size).
  check: {
    size: 28,
    viewBox: "0 0 34 34",
    stroke: { width: 3.5, cap: "round", join: "round" },
    body: <path d="M8 17.5l6 6 12-13" />,
  },
  // Otwarta kłódka (furtka gotowa / za wcześnie / po czasie).
  lock: {
    size: 38,
    viewBox: "0 0 40 40",
    stroke: { width: 3, cap: "round", join: "round" },
    body: (
      <>
        <rect x="8" y="18" width="24" height="16" rx="3" />
        <path d="M13 18v-5a7 7 0 0 1 13.5-2.5" />
      </>
    ),
  },
  // Kółko z wykrzyknikiem (odmowa / furtka nie odpowiada).
  stop: {
    size: 42,
    viewBox: "0 0 40 40",
    stroke: { width: 3, cap: "round" },
    body: (
      <>
        <circle cx="20" cy="20" r="15" />
        <path d="M20 12v10M20 28v0.5" />
      </>
    ),
  },
  // Dolna nawigacja: pinezka „Odkrywaj”.
  "nav-discover": {
    size: 22,
    viewBox: "0 0 22 22",
    stroke: { width: 1.7, cap: "round", join: "round" },
    body: (
      <>
        <path d="M11 2.5a6.5 6.5 0 0 0-6.5 6.5c0 4.7 6.5 10.5 6.5 10.5s6.5-5.8 6.5-10.5A6.5 6.5 0 0 0 11 2.5z" />
        <circle cx="11" cy="9" r="2.3" />
      </>
    ),
  },
  // Dolna nawigacja: bilet „Moje bilety”.
  "nav-tickets": {
    size: 22,
    viewBox: "0 0 22 22",
    stroke: { width: 1.7, cap: "round", join: "round" },
    body: <path d="M3 5.5h16V9a2 2 0 0 0 0 4v3.5H3V13a2 2 0 0 0 0-4z" />,
  },
  // Dolna nawigacja: sylwetka „Profil”.
  "nav-profile": {
    size: 22,
    viewBox: "0 0 22 22",
    stroke: { width: 1.7, cap: "round", join: "round" },
    body: (
      <>
        <circle cx="11" cy="8" r="3.5" />
        <path d="M4 19c1-3.5 3.8-5 7-5s6 1.5 7 5" />
      </>
    ),
  },
};

export interface IconProps {
  name: IconName;
  /** Nadpisuje domyślny rozmiar z prototypu (np. check 64 w furtce). */
  size?: number;
  className?: string;
  /** Dodatkowe atrybuty ścieżki ptaszka do animacji rysowania (sg-check): przekaż przez `pathProps`. */
  pathProps?: SVGProps<SVGPathElement>;
}

export function Icon({ name, size, className, pathProps }: IconProps) {
  const def = ICONS[name];
  const s = size ?? def.size;
  // Ptaszek z animacją rysowania potrzebuje atrybutów na samej ścieżce (stroke-dasharray + animation).
  const body = name === "check" && pathProps ? <path d="M8 17.5l6 6 12-13" {...pathProps} /> : def.body;
  return (
    <svg
      aria-hidden="true"
      width={s}
      height={s}
      viewBox={def.viewBox}
      fill="none"
      stroke={def.stroke.color ?? "currentColor"}
      strokeWidth={def.stroke.width}
      strokeLinecap={def.stroke.cap}
      strokeLinejoin={def.stroke.join}
      className={className}
    >
      {body}
    </svg>
  );
}
