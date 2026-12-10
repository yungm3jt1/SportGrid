"use client";

import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "../../ui/cn";
import { Spinner } from "./Spinner";

// Przyciski z prototypu. Ugięcie przy naciśnięciu (scale .97 w 120 ms) daje globalna reguła
// `.sg-app button` w styles/resident.css — tu tylko wygląd.

/**
 * primary   — biały CTA (#F5F5F5 / #09090B), 56 px, radius 8, 17 px 600.
 * secondary — ciemny (#1F1F22 / #F5F5F5), np. "Trasa do wejścia" w furtce.
 * text      — przezroczysty przycisk tekstowy 44 px, 15 px 600 ("Wróć do mapy", "Zmień numer").
 */
export type ButtonVariant = "primary" | "secondary" | "text";

/** lg = 56 px / 17 px (domyślny CTA), md = 52 px / 16 px ("Otwórz furtkę" na liście biletów). */
export type ButtonSize = "lg" | "md";

export interface SgButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Pokazuje kręciołek 18 px przed tekstem i ustawia aria-busy (tylko primary). */
  busy?: boolean;
  /**
   * Wygląd „wyłączony” (#1F1F22 / #8A8A93). Osobno od `disabled`, bo prototyp ma też stan
   * "Szukamy obiektów" z kursorem `progress` zamiast `not-allowed`.
   */
  dim?: "not-allowed" | "progress";
}

const SIZE: Record<ButtonSize, string> = {
  lg: "h-[56px] text-[17px]",
  md: "h-[52px] text-[16px]",
};

export const Button = forwardRef<HTMLButtonElement, SgButtonProps>(function Button(
  { variant = "primary", size = "lg", busy = false, dim, className, children, type = "button", ...rest },
  ref,
) {
  if (variant === "text") {
    return (
      <button
        ref={ref}
        type={type}
        className={cn("h-[44px] border-0 bg-transparent text-[15px] font-[600] text-sg-text", className)}
        {...rest}
      >
        {children}
      </button>
    );
  }
  // Przycisk wyłączony z powodu braku miejsc/kodu: kolory z prototypu, nie domyślne opacity.
  const dimmed = dim ?? (rest.disabled && variant === "primary" ? "not-allowed" : undefined);
  const skin = dimmed
    ? cn("bg-sg-surface-2 text-sg-muted", dimmed === "progress" ? "cursor-progress" : "cursor-not-allowed")
    : variant === "primary"
      ? "bg-sg-text text-sg-canvas"
      : "bg-sg-surface-2 text-sg-text";
  return (
    <button
      ref={ref}
      type={type}
      aria-busy={busy || undefined}
      className={cn(
        "flex items-center justify-center gap-[10px] rounded-[8px] border-0 font-[600]",
        SIZE[size],
        skin,
        className,
      )}
      {...rest}
    >
      {busy && <Spinner variant="on-light" />}
      {children}
    </button>
  );
});
