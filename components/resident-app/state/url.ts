// Synchronizacja ekranu z adresem URL: `/app?s=<ekran>&f=<obiekt>&b=<rezerwacja>`.
// Dzięki temu działają: przycisk "Wstecz" w przeglądarce/telefonie, odświeżenie strony
// i głębokie linki ze starych adresów (/obiekty/[id], /moje/[id] → redirect na /app?...).

import type { ResidentState, Screen } from "./types";

const SCREENS: readonly Screen[] = [
  "home",
  "search",
  "results",
  "facility",
  "confirmed",
  "ticket",
  "gate",
  "tickets",
  "profile",
];

export interface UrlState {
  screen: Screen;
  facilityId: string | null;
  bookingId: string | null;
}

/** Minimalny interfejs zgodny z URLSearchParams i ReadonlyURLSearchParams z next/navigation. */
interface ParamsLike {
  get(name: string): string | null;
}

/**
 * Czyta stan z parametrów. Ekrany, które nie mają sensu bez danych z sesji
 * (search/results/confirmed), wracają na home — ich stan żyje tylko w pamięci.
 */
export function parseUrl(params: ParamsLike | null | undefined): UrlState {
  const raw = params?.get("s") ?? "home";
  let screen: Screen = (SCREENS as readonly string[]).includes(raw) ? (raw as Screen) : "home";
  const facilityId = params?.get("f") || null;
  const bookingId = params?.get("b") || null;
  if (screen === "search" || screen === "results" || screen === "confirmed") screen = "home";
  if (screen === "facility" && !facilityId) screen = "home";
  if ((screen === "ticket" || screen === "gate") && !bookingId) screen = "tickets";
  return { screen, facilityId, bookingId };
}

/** Część stanu, która trafia do URL — zmiana czegokolwiek innego nie dodaje wpisu w historii. */
export function urlStateOf(state: ResidentState): UrlState {
  const s = state.screen;
  return {
    screen: s,
    facilityId: s === "facility" || s === "confirmed" ? state.facilityId : null,
    bookingId: s === "ticket" || s === "gate" ? state.ticketBookingId : null,
  };
}

/** Buduje adres względem bieżącej ścieżki (np. "/app?s=facility&f=pool-01"); home = czysta ścieżka. */
export function buildUrl(u: UrlState, pathname = "/app"): string {
  const p = new URLSearchParams();
  if (u.screen !== "home") p.set("s", u.screen);
  if (u.facilityId) p.set("f", u.facilityId);
  if (u.bookingId) p.set("b", u.bookingId);
  const q = p.toString();
  return q ? `${pathname}?${q}` : pathname;
}

export function sameUrlState(a: UrlState, b: UrlState): boolean {
  return a.screen === b.screen && a.facilityId === b.facilityId && a.bookingId === b.bookingId;
}
