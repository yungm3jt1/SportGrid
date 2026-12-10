"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useSession } from "../auth/Session";
import { cn } from "../ui/cn";
import { BrandMark } from "./BrandMark";
import { DemoDataBanner } from "./DemoDataBanner";

export interface NavItem {
  href: string;
  label: string;
  /** zawartość <svg viewBox="0 0 24 24"> (ścieżki) */
  icon: ReactNode;
  /** dokładne dopasowanie ścieżki (dla strony głównej sekcji) */
  exact?: boolean;
  /** nagłówek grupy w nawigacji (np. „Operacje”) — pokazywany przy pierwszej pozycji grupy */
  group?: string;
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

/**
 * Układ personelu (operator, szkoła, gmina): ciemny pas nawigacji 248 px z grupami (desktop, zwijany do ikon),
 * szuflada na mobile. Treść na ciepłym papierze; strona nigdy nie przewija się w poziomie.
 */
export function StaffShell({ roleLabel, nav, children }: { roleLabel: string; nav: NavItem[]; children: ReactNode }) {
  const pathname = usePathname();
  const { user, meta, logout } = useSession();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  const isActive = (item: NavItem) => (item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`));

  const navList = (compact: boolean) => (
    <ul className="space-y-0.5">
      {nav.map((item, i) => (
        <li key={item.href}>
          {item.group && item.group !== nav[i - 1]?.group && !compact && (
            <p className={cn("px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-night-muted/80", i > 0 && "pt-5")}>{item.group}</p>
          )}
          {item.group && item.group !== nav[i - 1]?.group && compact && i > 0 && <hr className="mx-3 my-2 border-night-line" />}
          <Link
            href={item.href}
            aria-current={isActive(item) ? "page" : undefined}
            title={compact ? item.label : undefined}
            className={cn(
              "relative flex h-9 items-center gap-3 rounded-lg px-3 text-[14.5px] transition-colors",
              isActive(item) ? "bg-night-2 font-medium text-white" : "text-night-muted hover:bg-night-2/60 hover:text-white",
              compact && "justify-center px-0",
            )}
          >
            {isActive(item) && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-signal" />}
            <Icon>{item.icon}</Icon>
            <span className={cn(compact && "sr-only")}>{item.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );

  const brand = (compact: boolean) => (
    <div className={cn("flex h-16 items-center gap-2 px-4", compact && "justify-center px-0")}>
      <BrandMark tone="dark" withName={!compact} />
    </div>
  );

  const account = (
    <div className="flex items-center gap-2.5 px-3 pb-2">
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-night-2 text-xs font-semibold text-night-ink">
        {user.displayName
          .replace(/\(.*\)/, "")
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w) => w[0])
          .join("")}
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-night-ink" title={user.displayName}>
          {user.displayName.replace(/\s*\(konto demo\)/, "")}
        </p>
        <p className="text-xs text-night-muted">
          {roleLabel} ·{" "}
          <button type="button" onClick={logout} className="hover:text-white hover:underline">
            Wyloguj
          </button>
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:shadow-pop"
      >
        Przejdź do treści
      </a>

      <aside className={cn("fixed inset-y-0 left-0 z-30 hidden flex-col bg-night transition-[width] lg:flex", collapsed ? "w-16" : "w-[248px]")}>
        {brand(collapsed)}
        <nav aria-label="Nawigacja główna" className="flex-1 overflow-y-auto px-2.5 py-2">
          {navList(collapsed)}
        </nav>
        <div className="border-t border-night-line p-2.5 pt-3">
          {!collapsed && account}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Rozwiń menu" : "Zwiń menu"}
            className="flex h-8 w-full items-center justify-center rounded-md text-xs text-night-muted hover:bg-night-2 hover:text-white"
          >
            {collapsed ? "»" : "« Zwiń"}
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 bg-night px-3 text-night-ink lg:hidden">
        <button
          type="button"
          onClick={() => setDrawer(true)}
          aria-label="Otwórz menu"
          aria-expanded={drawer}
          className="grid size-10 place-items-center rounded-md hover:bg-night-2"
        >
          <Icon>
            <path d="M4 6h16M4 12h16M4 18h16" />
          </Icon>
        </button>
        <BrandMark tone="dark" />
        <span className="truncate text-sm text-night-muted">· {roleLabel}</span>
      </header>
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Zamknij menu" className="absolute inset-0 bg-ink/40" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[272px] max-w-[85vw] flex-col bg-night shadow-pop">
            {brand(false)}
            <nav aria-label="Nawigacja główna" className="flex-1 overflow-y-auto px-2.5 py-2">
              {navList(false)}
            </nav>
            <div className="border-t border-night-line p-2.5 pt-3">{account}</div>
          </div>
        </div>
      )}

      <div className={cn("transition-[padding]", collapsed ? "lg:pl-16" : "lg:pl-[248px]")}>
        <DemoDataBanner meta={meta} compact />
        <main id="main" className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
          {children}
        </main>
      </div>
    </div>
  );
}

/** Nagłówek strony: tytuł + opis + akcje, zawijany na wąskich ekranach. */
export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-sm text-ink-muted">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-[15px] text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Ikony nawigacji (ścieżki SVG 24×24, stroke). */
export const NAV_ICONS = {
  dashboard: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  calendar: <path d="M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />,
  match: <path d="M4 6h7M4 12h4M4 18h7M14 6l3 3 3-3M17 9v9M13 15h8" />,
  device: <path d="M12 3v3M5.6 5.6l2.1 2.1M3 12h3M18 12h3M16.3 7.7l2.1-2.1M8 21h8M10 17h4M12 9a4 4 0 0 1 2 7.5V17h-4v-.5A4 4 0 0 1 12 9Z" />,
  report: <path d="M5 20V10M12 20V4M19 20v-7" />,
  bench: <path d="M4 18h16M7 18V9M12 18V6M17 18v-4" />,
  building: <path d="M4 20h16M6 20V8l6-4 6 4v12M10 20v-5h4v5M9 11h.01M15 11h.01" />,
};
