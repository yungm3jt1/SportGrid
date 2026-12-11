"use client";

// Warstwa danych aplikacji mieszkańca: katalog (obiekty+szkoły), dostępność wybranego dnia,
// rezerwacje i bilety zalogowanego użytkownika, trasy piesze. Wszystko z API (getApi) —
// jedyne mocki to moduły z lib/demo, każdy oznaczony "// DEMO:".
//
// Zasada: ten hook tylko POBIERA i przechowuje surowe dane. Wszystko, co pochodne
// (etykiety, ceny, rankingi), liczą czyste funkcje w state/selectors.ts — łatwo je czytać i testować.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePublicSession } from "@/components/auth/PublicSession";
import {
  addDaysYmd,
  getApi,
  warsawDayRange,
  warsawYmd,
  type Booking,
  type Facility,
  type FacilityPhoto,
  type School,
  type Slot,
  type Ticket,
  type User,
} from "@/lib/client";
import { loadCatalog, type Catalog } from "@/lib/client/catalog";
import {
  DEMO_USER_LOCATION,
  accessFor,
  contentKind,
  estimateWalk,
  facilityAddress,
  facilityContent,
  facilityShortName,
  galleryPhotos,
  fetchWalkRoute,
  formatWalkDistance,
  formatWalkDuration,
  type AccessKind,
  type ContentKind,
  type FacilityContent,
  type GalleryPhoto,
  type WalkRoute,
} from "@/lib/demo";
import type { DayIndex, ResidentState } from "../state/types";

/** Obiekt gotowy do wyświetlenia: dane API + pola pochodne potrzebne każdemu ekranowi. */
export interface FacilityView {
  id: string;
  facility: Facility;
  school: School | undefined;
  /** Rodzaj w słowniku prototypu (pool/hall/pitch) — steruje tekstami i rodzajem gramatycznym. */
  kind: ContentKind;
  /** Krótka nazwa jak w prototypie: "Basen ZS 105". */
  name: string;
  /** "Zespół Szkół nr 105". */
  addr: string;
  coords: { lat: number; lng: number } | null;
  /** DEMO: furtka z telefonu vs kod QR (lib/demo/access.ts). */
  access: AccessKind;
  distanceM: number;
  durationS: number;
  /** "1,3 km" */
  distLabel: string;
  /** "16 min" */
  walkLabel: string;
  /** true = liczby z prawdziwej trasy OSRM, false = szacunek z linii prostej. */
  routed: boolean;
  /**
   * Slajdy galerii: pełna lista zdjęć po pobraniu (GET /facilities/:id/photos), wcześniej okładka
   * z katalogu (`facility.cover`), a bez żadnego zdjęcia — ilustracja rodzaju obiektu.
   */
  photos: GalleryPhoto[];
  content: FacilityContent;
}

/** Jeden z czterech dni wyszukiwarki (dziś + 3). */
export interface DayInfo {
  index: DayIndex;
  /** YYYY-MM-DD w strefie Warszawy. */
  ymd: string;
  /** Chip: "Dziś", "Jutro", "Sob.", "Niedz." */
  chip: string;
  /** Długa forma w wierszach: "Dziś", "Jutro", "Sob. 12.12". */
  word: string;
  /** Data na bilecie: "Czw. 10.12". */
  short: string;
}

export interface ResidentData {
  /** "loading" do pierwszego katalogu; "error" gdy katalog się nie pobrał (retry()). */
  status: "loading" | "ready" | "error";
  error: unknown;
  catalog: Catalog | undefined;
  /** Tylko obiekty ACTIVE (decyzja z ARCH: nieaktywne ukrywamy), posortowane po id. */
  facilities: FacilityView[];
  facilityById: Map<string, FacilityView>;
  todayYmd: string;
  days: DayInfo[];
  /** Czas serwera (ms), odświeżany co 10 s — do podziału biletów i stanu furtki. */
  nowMs: number;
  serverNow: () => number;
  skewMs: number;
  user: User | null;
  sessionReady: boolean;
  /** Dzień wybrany w filtrach (YYYY-MM-DD). */
  dayYmd: string;
  /** Wolne sloty wybranego dnia per obiekt (partySize=1 — liczbę osób filtrujemy po stronie klienta). */
  availability: Map<string, Slot[]>;
  availabilityLoading: boolean;
  availabilityError: unknown;
  refreshAvailability: () => void;
  bookings: Booking[] | undefined;
  bookingsLoading: boolean;
  bookingsError: unknown;
  refreshBookings: () => void;
  /** Wstawia rezerwacje z odpowiedzi hold/pay bez czekania na ponowne GET /bookings. */
  mergeBookings: (items: Booking[]) => void;
  tickets: Map<string, Ticket>;
  ticketErrors: Map<string, unknown>;
  loadTicket: (bookingId: string) => Promise<Ticket>;
  putTicket: (t: Ticket) => void;
  /** Trasy piesze od użytkownika do obiektu (klucz = facilityId). */
  routes: Map<string, WalkRoute>;
  retry: () => void;
}

const WEEKDAY_SHORT = ["Niedz.", "Pon.", "Wt.", "Śr.", "Czw.", "Pt.", "Sob."];

/** "2026-12-12" → "12.12" (dzień bez zera wiodącego, miesiąc z zerem — jak "3.12" i "28.11" w prototypie). */
export function ymdDot(ymd: string): string {
  const [, m, d] = ymd.split("-").map(Number);
  return `${d}.${String(m).padStart(2, "0")}`;
}

/** Krótki dzień tygodnia z kropką: "Sob.". */
export function weekdayShort(ymd: string): string {
  return WEEKDAY_SHORT[new Date(`${ymd}T12:00:00Z`).getUTCDay()];
}

export function buildDays(todayYmd: string): DayInfo[] {
  return ([0, 1, 2, 3] as const).map((i) => {
    const ymd = addDaysYmd(todayYmd, i);
    const short = `${weekdayShort(ymd)} ${ymdDot(ymd)}`;
    return {
      index: i,
      ymd,
      chip: i === 0 ? "Dziś" : i === 1 ? "Jutro" : weekdayShort(ymd),
      word: i === 0 ? "Dziś" : i === 1 ? "Jutro" : short,
      short,
    };
  });
}

const NOW_TICK_MS = 10_000;

export function useResidentData(state: ResidentState): ResidentData {
  const session = usePublicSession();
  const { serverNow, skewMs, user, status: sessionStatus } = session;
  const api = getApi();

  // --- zegar ---------------------------------------------------------------------------
  // Tykamy co 10 s, nie co sekundę: wystarczy do przełączenia "Nadchodzące" → "Teraz"
  // i stanu furtki, a nie renderuje całej aplikacji 60 razy na minutę.
  // Od pierwszego renderu czas serwera (serverNow = zegar lokalny + zmierzony skew), nie zegar urządzenia.
  const [nowMs, setNowMs] = useState(() => serverNow());
  useEffect(() => {
    setNowMs(serverNow());
    const t = setInterval(() => setNowMs(serverNow()), NOW_TICK_MS);
    return () => clearInterval(t);
  }, [serverNow]);

  const todayYmd = useMemo(() => warsawYmd(new Date(nowMs)), [nowMs]);
  const days = useMemo(() => buildDays(todayYmd), [todayYmd]);
  const dayYmd = days[state.filters.dayIndex]?.ymd ?? todayYmd;

  // --- katalog -------------------------------------------------------------------------
  const [catalog, setCatalog] = useState<Catalog | undefined>(undefined);
  const [catalogError, setCatalogError] = useState<unknown>(undefined);
  const [catalogNonce, setCatalogNonce] = useState(0);
  useEffect(() => {
    let alive = true;
    setCatalogError(undefined);
    // loadCatalog cache'uje obietnicę na całą kartę — wiele komponentów, jedno żądanie.
    loadCatalog(catalogNonce > 0).then(
      (c) => alive && setCatalog(c),
      (e: unknown) => alive && setCatalogError(e),
    );
    return () => {
      alive = false;
    };
  }, [catalogNonce]);
  const retry = useCallback(() => setCatalogNonce((n) => n + 1), []);

  const active = useMemo(
    () => (catalog?.facilities ?? []).filter((f) => f.status === "ACTIVE"),
    [catalog],
  );

  // --- trasy piesze (DEMO proxy OSRM) ----------------------------------------------------
  // Pobieramy trasę do każdego aktywnego obiektu raz, żeby lista wyników, pinezki i arkusz
  // obiektu pokazywały TE SAME minuty. Proxy cache'uje odpowiedzi, więc to tanie.
  const [routes, setRoutes] = useState<Map<string, WalkRoute>>(() => new Map());
  useEffect(() => {
    const ctrl = new AbortController();
    for (const f of active) {
      if (!f.coordinates) continue;
      fetchWalkRoute(DEMO_USER_LOCATION, f.coordinates, ctrl.signal).then(
        (r) => setRoutes((m) => new Map(m).set(f.id, r)),
        () => undefined, // brak trasy = zostaje szacunek z linii prostej
      );
    }
    return () => ctrl.abort();
  }, [active]);

  // --- zdjęcia obiektu — leniwie, tylko dla otwartego obiektu --------------------------------
  // Katalog niesie już okładkę (cover), więc lista i pierwszy slajd mają obraz od razu; pełną listę
  // pobieramy dopiero przy otwarciu obiektu i trzymamy w pamięci karty (powrót do obiektu = bez żądania).
  const [photos, setPhotos] = useState<Map<string, FacilityPhoto[]>>(() => new Map());
  const photosAsked = useRef(new Set<string>());
  const focusedId = state.screen === "facility" ? state.facilityId : null;
  useEffect(() => {
    const asked = photosAsked.current;
    if (!focusedId || asked.has(focusedId)) return;
    asked.add(focusedId);
    const ctrl = new AbortController();
    let done = false;
    api.facilityPhotos(focusedId, undefined, ctrl.signal).then(
      (r) => {
        done = true;
        setPhotos((m) => new Map(m).set(focusedId, r.items.filter((p) => !p.hidden)));
      },
      // Błąd: zostaje okładka albo ilustracja; następne otwarcie spróbuje ponownie.
      () => {
        done = true;
        asked.delete(focusedId);
      },
    );
    return () => {
      ctrl.abort();
      // Przerwane przed odpowiedzią (zmiana obiektu, podwójny efekt w StrictMode) — wolno pytać znowu.
      if (!done) asked.delete(focusedId);
    };
  }, [api, focusedId]);

  const facilities = useMemo<FacilityView[]>(
    () =>
      active.map((f) => {
        const school = catalog?.schoolById.get(f.schoolId);
        const coords = f.coordinates ?? null;
        const route = routes.get(f.id);
        const est = coords ? estimateWalk(DEMO_USER_LOCATION, coords) : { distanceM: 0, durationS: 0 };
        const distanceM = route?.distanceM ?? est.distanceM;
        const durationS = route?.durationS ?? est.durationS;
        const kind = contentKind(f);
        return {
          id: f.id,
          facility: f,
          school,
          kind,
          name: facilityShortName(f, school),
          addr: facilityAddress(f, school),
          coords,
          access: accessFor(f.id, f.kind, f.origin?.source),
          distanceM,
          durationS,
          distLabel: formatWalkDistance(distanceM),
          walkLabel: formatWalkDuration(durationS),
          routed: route?.source === "osrm",
          photos: galleryPhotos(kind, f.cover ?? null, photos.get(f.id)),
          content: facilityContent(f, school, todayYmd),
        };
      }),
    [active, catalog, routes, todayYmd, photos],
  );
  const facilityById = useMemo(() => new Map(facilities.map((f) => [f.id, f])), [facilities]);

  // --- dostępność wybranego dnia ----------------------------------------------------------
  // Jedno zapytanie na obiekt z partySize=1: dostajemy wszystkie wolne sloty z remainingCapacity,
  // a liczbę osób porównujemy sami (dzięki temu "O 18:00 wolnych jest 3 z 24" działa dla każdej grupy).
  const [avail, setAvail] = useState<{ key: string; map: Map<string, Slot[]>; error: unknown } | null>(null);
  const [availNonce, setAvailNonce] = useState(0);
  const availKey = `${dayYmd}|${availNonce}|${active.map((f) => f.id).join(",")}`;
  useEffect(() => {
    if (active.length === 0) return;
    const ctrl = new AbortController();
    const { from, to } = warsawDayRange(dayYmd);
    let failures = 0;
    let lastError: unknown;
    Promise.all(
      active.map((f) =>
        api.availability({ facilityId: f.id, from, to, partySize: 1 }, ctrl.signal).then(
          (r) => [f.id, r.items] as const,
          (e: unknown) => {
            failures++;
            lastError = e;
            return [f.id, [] as Slot[]] as const;
          },
        ),
      ),
    ).then((entries) => {
      if (ctrl.signal.aborted) return;
      // Błąd pokazujemy tylko, gdy padły WSZYSTKIE obiekty — pojedynczy brak to po prostu brak slotów.
      setAvail({ key: availKey, map: new Map(entries), error: failures === active.length ? lastError : undefined });
    });
    return () => ctrl.abort();
    // availKey zawiera wszystkie zależności (dzień, nonce, lista obiektów).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availKey]);
  const refreshAvailability = useCallback(() => setAvailNonce((n) => n + 1), []);
  const availFresh = avail?.key === availKey;
  const emptyAvail = useMemo(() => new Map<string, Slot[]>(), []);

  // --- rezerwacje użytkownika -------------------------------------------------------------
  const [bookings, setBookings] = useState<Booking[] | undefined>(undefined);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingsError, setBookingsError] = useState<unknown>(undefined);
  const [bookingsNonce, setBookingsNonce] = useState(0);
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId) {
      setBookings(undefined);
      return;
    }
    let alive = true;
    setBookingsLoading(true);
    api.bookings({ limit: 200 }).then(
      (r) => {
        if (!alive) return;
        // „Moje bilety” = tylko rezerwacje zalogowanej osoby. Operator (wspólna sesja z panelem MOSiR w tej samej
        // przeglądarce) dostaje z API wszystkie rezerwacje w systemie — bez tego filtra lista była zalana historią.
        setBookings(r.items.filter((b) => b.userId === userId));
        setBookingsError(undefined);
        setBookingsLoading(false);
      },
      (e: unknown) => {
        if (!alive) return;
        setBookingsError(e);
        setBookingsLoading(false);
      },
    );
    return () => {
      alive = false;
    };
  }, [api, userId, bookingsNonce]);
  const refreshBookings = useCallback(() => setBookingsNonce((n) => n + 1), []);

  // Lista "Moje bilety" ma być świeża przy każdym wejściu (bilet mógł zostać anulowany przez operatora).
  useEffect(() => {
    if (state.screen === "tickets") refreshBookings();
  }, [state.screen, refreshBookings]);

  const mergeBookings = useCallback((items: Booking[]) => {
    setBookings((prev) => {
      const byId = new Map((prev ?? []).map((b) => [b.id, b]));
      for (const b of items) byId.set(b.id, b);
      return [...byId.values()].sort((a, b) => a.startAt.localeCompare(b.startAt) || a.id.localeCompare(b.id));
    });
  }, []);

  // --- bilety (kody QR) — leniwie, bo GET /ticket ma limit 30/min -----------------------------
  const [tickets, setTickets] = useState<Map<string, Ticket>>(() => new Map());
  const [ticketErrors, setTicketErrors] = useState<Map<string, unknown>>(() => new Map());
  const inflight = useRef(new Map<string, Promise<Ticket>>());
  const ticketsRef = useRef(tickets);
  ticketsRef.current = tickets;

  const putTicket = useCallback((t: Ticket) => setTickets((m) => new Map(m).set(t.bookingId, t)), []);

  const loadTicket = useCallback(
    (bookingId: string): Promise<Ticket> => {
      const have = ticketsRef.current.get(bookingId);
      if (have) return Promise.resolve(have);
      let p = inflight.current.get(bookingId);
      if (!p) {
        p = api
          .ticket(bookingId)
          .then((t) => {
            putTicket(t);
            setTicketErrors((m) => {
              const n = new Map(m);
              n.delete(bookingId);
              return n;
            });
            return t;
          })
          .catch((e: unknown) => {
            setTicketErrors((m) => new Map(m).set(bookingId, e));
            throw e;
          })
          .finally(() => inflight.current.delete(bookingId));
        inflight.current.set(bookingId, p);
      }
      return p;
    },
    [api, putTicket],
  );

  // Otwarcie biletu/furtki = pobierz kod i okno ważności (validFrom/validUntil z serwera).
  useEffect(() => {
    if (!userId || !state.ticketBookingId) return;
    if (state.screen !== "ticket" && state.screen !== "gate") return;
    loadTicket(state.ticketBookingId).catch(() => undefined);
  }, [userId, state.screen, state.ticketBookingId, loadTicket]);

  // Wylogowanie czyści dane prywatne.
  useEffect(() => {
    if (userId) return;
    setTickets(new Map());
    setTicketErrors(new Map());
  }, [userId]);

  const status: ResidentData["status"] = catalog ? "ready" : catalogError ? "error" : "loading";

  return {
    status,
    error: catalogError,
    catalog,
    facilities,
    facilityById,
    todayYmd,
    days,
    nowMs,
    serverNow,
    skewMs,
    user,
    sessionReady: sessionStatus === "ready",
    dayYmd,
    availability: availFresh && avail ? avail.map : emptyAvail,
    availabilityLoading: !availFresh && active.length > 0,
    availabilityError: availFresh ? avail?.error : undefined,
    refreshAvailability,
    bookings,
    bookingsLoading,
    bookingsError,
    refreshBookings,
    mergeBookings,
    tickets,
    ticketErrors,
    loadTicket,
    putTicket,
    routes,
    retry,
  };
}
