// Kształt stanu aplikacji mieszkańca. Jeden store (useReducer + Context) — ekrany
// czytają stan i wołają `actions`, nigdy nie dispatchują bezpośrednio.
// Kontrakt z ARCH.md: pola można dodawać, nie zmieniać nazw (inni agenci kodują pod ten plik).

export type Screen =
  | "home"
  | "search"
  | "results"
  | "facility"
  | "confirmed"
  | "ticket"
  | "gate"
  | "tickets"
  | "profile";

export type Activity = "swim" | "foot" | "bask" | "voll" | "tenn" | "other";

/** "ticket" = bilet wstępu (basen, pojemność), "excl" = obiekt na wyłączność. */
export type Mode = "ticket" | "excl";

export type DayIndex = 0 | 1 | 2 | 3;

export interface Filters {
  activity: Activity;
  mode: Mode;
  /** 0 = dziś, 1 = jutro, … (dni liczone od serverNow w strefie Warszawy). */
  dayIndex: DayIndex;
  /** Pełna godzina 16..20 (chip godziny w wyszukiwarce). */
  hour: number;
  /** Liczba osób 1..30. */
  party: number;
}

export type PayStep =
  | "none"
  | "method"
  | "blik"
  | "bank"
  | "processing"
  | "failed"
  | "capacity"
  | "free";

/** 0 = BLIK, 1 = karta (DEMO), 2 = przelew / bank. */
export type PayMethod = 0 | 1 | 2;

export type AuthStep = "none" | "phone" | "sending" | "code" | "verifying";

export type GateStep =
  | "idle"
  | "connecting"
  | "opening"
  | "acked"
  | "open"
  | "denied"
  | "offline"
  | "expired"
  | "early";

export interface OrderState {
  /** ISO startAt wybranych slotów — zawsze ciągły blok, posortowany rosnąco. */
  slotStarts: string[];
  /** DEMO: długość wejścia na basen (tylko tryb biletowy). */
  durationMin: 60 | 90;
  /** DEMO: tor na wyłączność na basenie. */
  lane: boolean;
}

/**
 * Migawka zamówienia z chwili kliknięcia "Kup"/"Zarezerwuj". Po holdzie nasze własne sloty
 * znikają z /availability, więc arkusz płatności NIE może liczyć kwoty z bieżącej dostępności.
 */
export interface OrderSnapshot {
  facilityId: string;
  resourceId: string;
  /** Prawdziwe sloty backendu — po jednym holdzie na slot. */
  slots: { startAt: string; endAt: string }[];
  /** Zakres pokazywany użytkownikowi (basen DEMO: start + 60/90 min). */
  displayStartAt: string;
  displayEndAt: string;
  partySize: number;
  totalGrosze: number;
  exclusive: boolean;
  ymd: string;
  /** "Basen ZS 105 · 18:00–19:00" — nagłówek arkusza płatności. */
  summary: string;
  /** Lider grupy rezerwuje obiekt GROUPS_ONLY w imieniu grupy. */
  groupId?: string;
}

export interface PayState {
  step: PayStep;
  method: PayMethod;
  blik: string;
  /** Rezerwacje utworzone przez hold — płacimy każdą osobno. */
  bookingIds: string[];
  /** Najwcześniejszy holdExpiresAt ze wszystkich holdów (licznik "trzymamy miejsca"). */
  holdExpiresAt: string | null;
  /** Komunikat błędu (role="alert") — pokazywany w arkuszu albo w stopce obiektu. */
  error: string | null;
  snapshot: OrderSnapshot | null;
}

export interface AuthState {
  step: AuthStep;
  /** Dokąd wrócić po zalogowaniu: kontynuacja zamówienia albo profil. */
  then: "order" | "profile";
  phone: string;
  code: string;
  error: string | null;
}

export interface GateState {
  step: GateStep;
  commandId: string | null;
  /** Polski tekst powodu odmowy / błędu do wyświetlenia. */
  reason: string | null;
}

export interface LastOrder {
  bookingIds: string[];
  facilityId: string;
  exclusive: boolean;
  /** "BLIK" | "karta" | "przelew" — pusty dla rezerwacji bezpłatnej. */
  methodLabel: string;
  // Migawka zamówienia: ekran "potwierdzone" nie czeka na ponowne pobranie /bookings.
  startAt: string;
  /** Koniec wyświetlany (dla basenu DEMO: start + 60/90 min). */
  endAt: string;
  partySize: number;
  /** Kwota pokazana użytkownikowi w groszach (0 = bezpłatnie). */
  totalGrosze: number;
  /** Dzień zamówienia jako YYYY-MM-DD (Warszawa) — do etykiety "Dziś"/"Jutro". */
  ymd: string;
}

export interface ToastState {
  id: number;
  text: string;
}

export interface ResidentState {
  screen: Screen;
  /** Skąd otwarto obiekt — "Wstecz" wraca na home albo do wyników. */
  from: "home" | "results";
  /** JEDNO źródło filtrów: search → results → facility → zamówienie. */
  filters: Filters;
  /** Pole tekstowe wyszukiwarki. */
  query: string;
  /** Baseny vs sala/boisko. */
  resultsKind: "pool" | "venue";
  /** Zaznaczony obiekt na liście wyników (FacilityId). */
  selectedId: string | null;
  /** Otwarty obiekt (FacilityId). */
  facilityId: string | null;
  /** Faza 2 otwarcia obiektu (po 560 ms arkusz rośnie do pełnej wysokości). */
  reveal: boolean;
  resultsExpanded: boolean;
  resultsLoading: boolean;
  order: OrderState;
  /** Indeks zdjęcia w galerii 0..4. */
  photo: number;
  hoursOpen: boolean;
  rulesOpen: boolean;
  pay: PayState;
  auth: AuthState;
  /** Rezerwacja pokazywana w nakładce biletu / furtki. */
  ticketBookingId: string | null;
  /** Ekran pod nakładką biletu/furtki — tu wraca closeOverlay(). */
  overlayFrom: "confirmed" | "tickets";
  gate: GateState;
  lastOrder: LastOrder | null;
  toast: ToastState | null;
  /** Licznik restartujący animację pingu lokalizacji (zmiana klucza = nowa animacja). */
  ping: number;
  /** DEMO: numer telefonu z udawanego logowania SMS (profil "+48 600 100 200"). */
  userPhone: string | null;
  /** Licznik żądań pokazania trasy na mapie (RouteBand/mapa reagują na zmianę). */
  routeNonce: number;
}
