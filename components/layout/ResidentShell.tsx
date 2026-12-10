"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useSession } from "../auth/Session";
import { cn } from "../ui/cn";
import { BrandMark } from "./BrandMark";
import { DemoDataBanner } from "./DemoDataBanner";

const NAV = [
  { href: "/app", label: "Odkrywaj", icon: <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4.3-4.3" />, exact: true },
  { href: "/app/bookings", label: "Moje rezerwacje", icon: <path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4V7Zm9 0v10" />, exact: false },
];

/**
 * Mieszkaniec: produkt konsumencki. /app (odkrywanie) = pełna szerokość z mapą; pozostałe ekrany — kolumna 640 px.
 * Telefon: dolna nawigacja; desktop: nawigacja w nagłówku.
 */
export function ResidentShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, meta, logout } = useSession();
  const wide = pathname === "/app";
  const active = (n: (typeof NAV)[number]) => (n.exact ? pathname === n.href || pathname.startsWith("/app/facility") : pathname.startsWith(n.href));

  return (
    <div className={cn(wide ? "flex h-dvh flex-col" : "min-h-dvh pb-[calc(64px+env(safe-area-inset-bottom,0px))] sm:pb-0")}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">
        Przejdź do treści
      </a>
      <header className="z-20 shrink-0 border-b border-line bg-surface">
        <div className={cn("mx-auto flex h-14 items-center justify-between gap-3 px-4", wide ? "max-w-none sm:px-5" : "max-w-[640px]")}>
          <Link href="/app" className="flex items-center gap-2" aria-label="SportGrid — odkrywaj obiekty">
            <BrandMark />
          </Link>
          <nav aria-label="Nawigacja" className="hidden gap-1 sm:flex">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active(n) ? "page" : undefined}
                className={cn("rounded-full px-3.5 py-1.5 text-sm", active(n) ? "bg-ink font-medium text-white" : "text-ink-muted hover:bg-sunken hover:text-ink")}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="flex min-w-0 items-center gap-1 text-sm">
            <span className="hidden max-w-[12rem] truncate text-ink-muted md:inline">{user.displayName}</span>
            <button type="button" onClick={logout} className="shrink-0 rounded-full px-3 py-1.5 font-medium text-brand hover:bg-sunken">
              Wyloguj
            </button>
          </div>
        </div>
      </header>
      <DemoDataBanner meta={meta} compact />
      <main id="main" className={cn(wide ? "relative min-h-0 flex-1 overflow-y-auto pb-[calc(64px+env(safe-area-inset-bottom,0px))] sm:pb-0 lg:overflow-hidden" : "mx-auto w-full max-w-[640px] px-4 py-4")}>
        {children}
      </main>

      <nav aria-label="Nawigacja dolna" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface sm:hidden">
        <ul className="mx-auto grid h-16 max-w-[640px] grid-cols-2">
          {NAV.map((n) => (
            <li key={n.href}>
              <Link
                href={n.href}
                aria-current={active(n) ? "page" : undefined}
                className={cn("flex h-full flex-col items-center justify-center gap-0.5 text-xs", active(n) ? "font-semibold text-ink" : "text-ink-muted")}
              >
                <svg viewBox="0 0 24 24" className={cn("size-6", active(n) && "text-brand")} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {n.icon}
                </svg>
                {n.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
