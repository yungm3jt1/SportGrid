"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { formatTime, getApi, warsawYmd, type Booking } from "@/lib/client";
import { useCatalog } from "@/lib/client/catalog";
import { useQuery } from "@/lib/client/hooks";
import { usePublicSession } from "../auth/PublicSession";
import { HOME_BY_ROLE } from "../auth/Session";
import { BrandMark } from "../layout/BrandMark";
import { DemoDataBanner } from "../layout/DemoDataBanner";
import { cn } from "../ui/cn";

/** Najbliższa potwierdzona rezerwacja (≤ 24 h) albo trwająca — do pigułki w nagłówku. */
export function useNextBooking() {
  const { user, serverNow } = usePublicSession();
  const isResident = user?.role === "RESIDENT";
  const q = useQuery(() => getApi().bookings({ status: "CONFIRMED", limit: 200 }), [user?.id], { enabled: isResident, pollMs: 60_000 });
  const now = serverNow();
  const next = (q.data?.items ?? [])
    .filter((b) => Date.parse(b.endAt) > now && Date.parse(b.startAt) - now < 24 * 3600_000)
    .sort((a, b) => a.startAt.localeCompare(b.startAt))[0] as Booking | undefined;
  const active = next ? Date.parse(next.startAt) - 15 * 60_000 <= now : false;
  return { next, active, refetch: q.refetch };
}

function NextBookingPill() {
  const { next, active } = useNextBooking();
  const catalog = useCatalog();
  const { serverNow } = usePublicSession();
  if (!next) return null;
  const facility = catalog.data?.resourceById.get(next.resourceId)?.facility;
  const school = facility ? catalog.data?.schoolById.get(facility.schoolId) : undefined;
  const today = warsawYmd(new Date(serverNow())) === warsawYmd(next.startAt);
  return (
    <Link
      href={`/moje/${encodeURIComponent(next.id)}`}
      data-testid="next-booking-pill"
      className={cn(
        "inline-flex h-9 min-w-0 items-center gap-2 rounded-full px-3 text-sm font-medium shadow-card transition-colors",
        active ? "bg-signal text-ink hover:bg-[#bfe63f]" : "bg-ink text-white hover:bg-ink/90",
      )}
    >
      {active && (
        <span className="relative flex size-2 shrink-0">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-ink/40" />
          <span className="relative inline-flex size-2 rounded-full bg-ink" />
        </span>
      )}
      <span className="truncate">
        {active ? "Teraz" : today ? `Dziś ${formatTime(next.startAt)}` : `Jutro ${formatTime(next.startAt)}`}
        {school && <span className="hidden sm:inline"> · {school.shortName}</span>}
      </span>
      <span className="shrink-0">{active ? "Otwórz wejście →" : "Bilet →"}</span>
    </Link>
  );
}

const NAV = [
  { href: "/", label: "Odkrywaj", icon: <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4.3-4.3" />, match: (p: string) => p === "/" || p.startsWith("/obiekty") },
  { href: "/moje", label: "Moje rezerwacje", icon: <path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4V7Zm9 0v10" />, match: (p: string) => p.startsWith("/moje") },
];

/**
 * Powłoka produktu dla mieszkańców — publiczna. Logowanie tylko gdy potrzebne (lejek rezerwacji, „Moje”).
 * `/` (odkrywanie) = pełna wysokość z mapą; pozostałe ekrany — wygodna kolumna treści.
 */
export function ConsumerShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, meta, status, logout } = usePublicSession();
  const wide = pathname === "/";
  const staff = user && user.role !== "RESIDENT";

  return (
    <div className={cn(wide ? "flex h-dvh flex-col" : "min-h-dvh pb-[calc(64px+env(safe-area-inset-bottom,0px))] sm:pb-0")}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">
        Przejdź do treści
      </a>
      <header className="z-30 shrink-0 border-b border-line bg-surface">
        <div className={cn("mx-auto flex h-14 items-center justify-between gap-3 px-4 sm:px-5", !wide && "max-w-[1180px]")}>
          <Link href="/" className="flex items-center gap-2" aria-label="SportGrid — strona główna">
            <BrandMark />
          </Link>
          <nav aria-label="Nawigacja" className="hidden items-center gap-1 sm:flex">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={n.match(pathname) ? "page" : undefined}
                className={cn("rounded-full px-3.5 py-1.5 text-sm", n.match(pathname) ? "bg-ink font-medium text-white" : "text-ink-muted hover:bg-sunken hover:text-ink")}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="flex min-w-0 items-center gap-2 text-sm">
            {user?.role === "RESIDENT" && <NextBookingPill />}
            {status === "loading" ? (
              <span className="h-9 w-24 animate-pulse rounded-full bg-sunken" aria-hidden="true" />
            ) : staff ? (
              <Link href={HOME_BY_ROLE[user.role]} className="rounded-full px-3 py-1.5 font-medium text-brand hover:bg-sunken">
                Panel
              </Link>
            ) : user ? (
              <button type="button" onClick={logout} className="hidden shrink-0 rounded-full px-3 py-1.5 text-ink-muted hover:bg-sunken hover:text-ink md:inline-flex" title={user.displayName}>
                Wyloguj
              </button>
            ) : (
              <Link
                href={`/logowanie?next=${encodeURIComponent(pathname)}`}
                className="shrink-0 rounded-full border border-line-strong px-3.5 py-1.5 font-medium text-ink hover:bg-sunken"
                data-testid="header-login"
              >
                Zaloguj się
              </Link>
            )}
          </div>
        </div>
      </header>
      <DemoDataBanner meta={meta} compact />
      <main
        id="main"
        className={cn(wide ? "relative min-h-0 flex-1 overflow-y-auto pb-[calc(64px+env(safe-area-inset-bottom,0px))] sm:pb-0 lg:overflow-hidden" : "mx-auto w-full max-w-[1180px] px-4 py-5 sm:px-5 sm:py-8")}
      >
        {children}
      </main>

      <nav aria-label="Nawigacja dolna" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface sm:hidden">
        <ul className="grid h-16 grid-cols-2">
          {NAV.map((n) => (
            <li key={n.href}>
              <Link
                href={n.href}
                aria-current={n.match(pathname) ? "page" : undefined}
                className={cn("flex h-full flex-col items-center justify-center gap-0.5 text-xs", n.match(pathname) ? "font-semibold text-ink" : "text-ink-muted")}
              >
                <svg viewBox="0 0 24 24" className={cn("size-6", n.match(pathname) && "text-brand")} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
