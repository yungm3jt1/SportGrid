import { cn } from "../../ui/cn";

// Trzy kręciołki z prototypu — różnią się rozmiarem, grubością i kolorem toru,
// bo każdy stoi na innym tle. Zawsze aria-hidden: stan ogłasza tekst obok (np. "Rezerwujemy").
const VARIANTS = {
  /** 18 px w białym przycisku CTA (zamówienie, płatność, wysyłanie kodu). */
  "on-light": "size-[18px] border-[2.5px] border-[rgba(9,9,11,0.2)] border-t-sg-canvas animate-[sg-spin_800ms_linear_infinite]",
  /** 16 px na ciemnym tle (sprawdzanie kodu SMS). */
  "on-dark": "size-[16px] border-[2px] border-sg-line-strong border-t-sg-text animate-[sg-spin_800ms_linear_infinite]",
  /** 44 px — oczekiwanie na bank. */
  large: "size-[44px] border-[3px] border-sg-line border-t-sg-text animate-[sg-spin_900ms_linear_infinite]",
} as const;

export type SpinnerVariant = keyof typeof VARIANTS;

export function Spinner({ variant = "on-light", className }: { variant?: SpinnerVariant; className?: string }) {
  return <span aria-hidden="true" className={cn("block shrink-0 rounded-full box-border", VARIANTS[variant], className)} />;
}
