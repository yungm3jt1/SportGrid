"use client";

import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, MouseEvent, ReactNode } from "react";
import { cx } from "./sx";

export type BtnVariant = "default" | "primary" | "ghost" | "danger";

const VARIANT: Record<BtnVariant, string> = { default: "", primary: "bp", ghost: "bg", danger: "bd" };

export function btnClass(variant: BtnVariant = "default", size?: "sm", extra?: string): string {
  return cx("btn", VARIANT[variant], size === "sm" && "bsm", extra);
}

export interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: BtnVariant;
  size?: "sm";
  /**
   * Przycisk nieaktywny Z WYJAŚNIENIEM (poprawka „martwych” przycisków prototypu):
   * zostaje w kolejności tabulacji, ma aria-disabled i podpowiedź (title), kliknięcie nic nie robi.
   */
  disabledReason?: string;
  children?: ReactNode;
}

/** Przycisk projektu: .btn (+ .bp główny, .bg duch, .bd niebezpieczny, .bsm mały). */
export function Btn({ variant = "default", size, disabledReason, className, onClick, type = "button", title, ...rest }: BtnProps) {
  const blocked = !!disabledReason;
  return (
    <button
      type={type}
      className={btnClass(variant, size, className)}
      aria-disabled={blocked || undefined}
      title={disabledReason ?? title}
      onClick={(e: MouseEvent<HTMLButtonElement>) => {
        if (blocked) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
      {...rest}
    />
  );
}

export interface BtnLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  href: string;
  variant?: BtnVariant;
  size?: "sm";
  children?: ReactNode;
}

/** Link wyglądający jak przycisk (nawigacja = <a>, nie <button>). */
export function BtnLink({ href, variant = "default", size, className, ...rest }: BtnLinkProps) {
  return <Link href={href} className={btnClass(variant, size, className)} {...rest} />;
}

/** Podkreślony link-przycisk projektu (.lnk), np. „Wszystkie”. */
export function Lnk({ className, type = "button", ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={cx("lnk", className)} {...rest} />;
}

/** .lnk jako prawdziwy link. */
export function LnkLink({ href, className, ...rest }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: string }) {
  return <Link href={href} className={cx("lnk", className)} {...rest} />;
}

/** Link wiersza tabeli (.rl), np. nazwa obiektu w tabeli. */
export function RowLink({ href, className, ...rest }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: string }) {
  return <Link href={href} className={cx("rl", className)} {...rest} />;
}
