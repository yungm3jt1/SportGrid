"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useSession } from "../auth/Session";
import { cn } from "../ui/cn";
import { DemoDataBanner } from "./DemoDataBanner";

export interface NavItem {
  href: string;
  label: string;
  /** zawartość <svg viewBox="0 0 24 24"> (ścieżki) */
  icon: ReactNode;
  /** dokładne dopasowanie ścieżki (dla strony głównej sekcji) */
  exact?: boolean;
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

/**
 * Układ operatora, szkoły i gminy: sidebar 232 px zwijany do ikon (desktop),
 * szuflada na mobile. Treść nigdy nie wymusza poziomego scrolla strony.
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
      {nav.map((item) => (
        <li key={item.href}>
          <Link
            href={item.href}
            aria-current={isActive(item) ? "page" : undefined}
            title={compact ? item.label : undefined}
            className={cn(
              "flex h-10 items-center gap-3 rounded-md px-3 text-[15px] transition-colors",
              isActive(item) ? "bg-brand-soft font-medium text-brand-ink" : "text-ink-muted hover:bg-sunken hover:text-ink",
              compact && "justify-center px-0",
            )}
          >
            <Icon>{item.icon}</Icon>
            <span className={cn(compact && "sr-only")}>{item.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );

  const brand = (compact: boolean) => (
    <div className={cn("flex h-14 items-center gap-2 px-4", compact && "justify-center px-0")}>
      <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-md bg-brand text-sm font-bold text-white">
        S
      </span>
      {!compact && (
        <div className="leading-tight">
          <p className="text-[15px] font-semibold text-ink">SportGrid</p>
          <p className="text-xs text-ink-muted">{roleLabel}</p>
        </div>
      )}
    </div>
  );

  const account = (
    <div className="px-3 pb-2">
      <p className="truncate text-sm font-medium text-ink" title={user.displayName}>
        {user.displayName}
      </p>
      <button type="button" onClick={logout} className="text-sm text-brand hover:underline">
        Wyloguj / zmień konto
      </button>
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

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-surface transition-[width] lg:flex",
          collapsed ? "w-16" : "w-[232px]",
        )}
      >
        {brand(collapsed)}
        <nav aria-label="Nawigacja główna" className="flex-1 overflow-y-auto px-2 py-2">
          {navList(collapsed)}
        </nav>
        <div className="border-t border-line p-2 pt-3">
          {!collapsed && account}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Rozwiń menu" : "Zwiń menu"}
            className="flex h-9 w-full items-center justify-center rounded-md text-sm text-ink-muted hover:bg-sunken"
          >
            {collapsed ? "»" : "« Zwiń menu"}
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-surface px-3 lg:hidden">
        <button
          type="button"
          onClick={() => setDrawer(true)}
          aria-label="Otwórz menu"
          aria-expanded={drawer}
          className="grid size-10 place-items-center rounded-md hover:bg-sunken"
        >
          <Icon>
            <path d="M4 6h16M4 12h16M4 18h16" />
          </Icon>
        </button>
        <p className="font-semibold">SportGrid</p>
        <p className="truncate text-sm text-ink-muted">· {roleLabel}</p>
      </header>
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Zamknij menu" className="absolute inset-0 bg-ink/30" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[260px] max-w-[85vw] flex-col bg-surface shadow-pop">
            {brand(false)}
            <nav aria-label="Nawigacja główna" className="flex-1 overflow-y-auto px-2 py-2">
              {navList(false)}
            </nav>
            <div className="border-t border-line p-2 pt-3">{account}</div>
          </div>
        </div>
      )}

      <div className={cn("transition-[padding]", collapsed ? "lg:pl-16" : "lg:pl-[232px]")}>
        <DemoDataBanner meta={meta} />
        <main id="main" className="mx-auto w-full max-w-[1280px] px-4 py-5 sm:px-6 lg:py-6">
          {children}
        </main>
      </div>
    </div>
  );
}

/** Nagłówek strony: tytuł + opis + akcje, zawijany na wąskich ekranach. */
export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-[15px] text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Ikony nawigacji (ścieżki SVG 24×24, stroke). */
export const NAV_ICONS = {
  dashboard: <path d="M4 13h6V4H4v9Zm10 7h6V11h-6v9ZM4 20h6v-4H4v4Zm10-16v4h6V4h-6Z" />,
  calendar: <path d="M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />,
  match: <path d="M4 6h7M4 12h4M4 18h7M14 6l3 3 3-3M17 9v9M13 15h8" />,
  device: <path d="M12 3v3M5.6 5.6l2.1 2.1M3 12h3M18 12h3M16.3 7.7l2.1-2.1M8 21h8M10 17h4M12 9a4 4 0 0 1 2 7.5V17h-4v-.5A4 4 0 0 1 12 9Z" />,
  report: <path d="M5 20V10M12 20V4M19 20v-7" />,
  bench: <path d="M4 18h16M7 18V9M12 18V6M17 18v-4" />,
  building: <path d="M4 20h16M6 20V8l6-4 6 4v12M10 20v-5h4v5M9 11h.01M15 11h.01" />,
};
