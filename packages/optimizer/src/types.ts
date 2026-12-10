/**
 * SPORTGRID optimizer — typy wejścia/wyjścia.
 *
 * Wyjście (Assignment / Unassigned / Metrics) odpowiada kontraktowi v1 (00_SHARED_CONTRACT.md §5).
 * Pola oznaczone jako "rozszerzenie" są addytywne i opcjonalne — nie łamią kontraktu.
 * Wejście (OptimizerInput) to wewnętrzny kształt, który adapter backendu (Agent 2)
 * buduje z aktualnych Resource/Slot/ScheduleBlock — optymalizator nie odpytuje bazy.
 */

/** Typ obiektu — wyłącznie informacyjny (dowolny napis, np. 'CLIMBING_WALL'); algorytm nie zawiera logiki zależnej od typu. */
export type FacilityKind = 'PITCH' | 'HALL' | 'POOL' | (string & {});
export type ResourceMode = 'EXCLUSIVE' | 'CAPACITY';

/** Zgodne z kontraktem v1: DemandRequest. */
export interface DemandRequest {
  id: string;
  requestedSport: string;
  /** ISO 8601 UTC — najwcześniejszy preferowany start. */
  earliestStart: string;
  /** ISO 8601 UTC — najpóźniejszy koniec (koniec gry, NIE ostatni start). */
  latestEnd: string;
  durationMinutes: number;
  partySize: number;
  preferredFacilityIds: string[];
  /** Łączny limit dla całej grupy, w groszach. */
  maxPriceGrosze?: number;
  /** O ile minut wolno wyjść poza okno [earliestStart, latestEnd] z każdej strony. */
  flexibilityMinutes: number;
  createdAt: string;
  /**
   * Rozszerzenie (Agent 2, integracja): jeśli podane — żądanie może dostać WYŁĄCZNIE te zasoby
   * (np. obiekt „tylko dla grup” wykluczony dla osoby bez grupy). Brak = wszystkie zasoby.
   */
  allowedResourceIds?: string[];
}

/** Metadane zasobu potrzebne optymalizatorowi (podzbiór Resource + Facility z kontraktu). */
export interface OptimizerResource {
  id: string;
  facilityId: string;
  /** Informacyjne — nie wpływa na decyzje algorytmu. */
  facilityKind?: FacilityKind;
  mode: ResourceMode;
  /** EXCLUSIVE: maks. liczba osób na raz; CAPACITY: łączny limit osób jednocześnie. */
  capacity: number;
  /** Opcjonalny dodatkowy limit grupy (np. facility.rules.maxPeople sprawdzany w hold). Efektywny limit = min(capacity, maxPartySize). */
  maxPartySize?: number;
  /**
   * Cena brutto za blok `durationMinutes`.
   * EXCLUSIVE: za cały zasób (grupa płaci raz). CAPACITY: za osobę.
   */
  priceGrossGrosze: number;
  durationMinutes: number;
  /**
   * Sporty/aktywności możliwe na zasobie (porównanie bez rozróżniania wielkości liter). Jedyne źródło zgodności —
   * brak listy = zasób niezgodny z każdym żądaniem (bez zgadywania po typie obiektu).
   */
  sports?: string[];
  bufferMinutes: number;
  /** Wymaga nadzoru (np. ratownik, instruktor) w całym slocie — pokrycie przez `staffWindows`. */
  requiresStaff: boolean;
}

/**
 * Wolny przedział z backendu (GET /availability → Slot).
 * Backend już odfiltrował SCHOOL/MAINTENANCE/HOLD/CONFIRMED i bufory wobec istniejących rezerwacji.
 */
export interface AvailabilitySlot {
  resourceId: string;
  startAt: string;
  endAt: string;
  remainingCapacity: number;
  priceGrosze?: number;
}

/**
 * Okno dostępności nadzoru. Z `resourceId` — dotyczy tylko tego zasobu (np. jednego toru);
 * bez — wszystkich zasobów obiektu `facilityId`.
 */
export interface StaffWindow {
  facilityId: string;
  resourceId?: string;
  startAt: string;
  endAt: string;
}

/** Fikcyjna macierz odległości na potrzeby demo (km). */
export interface DistanceEntry {
  requestId: string;
  facilityId: string;
  km: number;
}

/**
 * Cel główny (porównanie leksykograficzne, potem suma score):
 * REQUESTS — liczba obsłużonych grup (domyślnie); PERSON_MINUTES — suma osobo-minut.
 */
export type Objective = 'REQUESTS' | 'PERSON_MINUTES';

export interface OptimizerOptions {
  objective?: Objective;
  /**
   * EXACT_SLOTS (domyślnie) — kandydatem jest wyłącznie cały slot z `slots` (start i koniec slotu), czyli dokładnie
   * to, co backend przyjmie w POST /bookings/hold. Slot nie może być krótszy niż żądany czas; może być dłuższy
   * (kara w score). Cena = pełna cena slotu (formuła backendu priceFor).
   * WINDOWS — starty na siatce `stepMinutes` wewnątrz scalonych wolnych okien (analiza „co gdyby siatka była elastyczna”;
   * takich przydziałów NIE da się zarezerwować w obecnym backendzie).
   */
  slotMode?: 'WINDOWS' | 'EXACT_SLOTS';
  /** Siatka startów w minutach (domyślnie 15). */
  stepMinutes?: number;
  /** Maks. kandydatów na żądanie po ocenie (domyślnie 500 w EXACT_SLOTS, 40 w WINDOWS). Odcięcia raportuje metrics.truncatedRequests. */
  maxCandidatesPerRequest?: number;
  /** Limit węzłów branch-and-bound (domyślnie 200 000). */
  maxNodes?: number;
  /** Limit czasu przeszukiwania w ms (domyślnie 500). Przy osiągnięciu zwracamy najlepszy znaleziony wynik. */
  timeLimitMs?: number;
  /** Powyżej tylu żądań pomijamy dokładne przeszukiwanie (domyślnie 60). */
  exactMaxRequests?: number;
  /** Wstrzykiwany zegar (testy). Domyślnie performance.now. */
  now?: () => number;
}

export interface OptimizerInput {
  requests: DemandRequest[];
  resources: OptimizerResource[];
  slots: AvailabilitySlot[];
  /** Jeśli pominięte, zasoby z requiresStaff=true traktujemy jako NIEDOSTĘPNE (bezpieczny default). */
  staffWindows?: StaffWindow[];
  distances?: DistanceEntry[];
  /** Zakres analizy (ISO UTC). Kandydaci poza zakresem są odrzucani. */
  from: string;
  to: string;
  options?: OptimizerOptions;
}

/** Zgodne z kontraktem v1: Assignment. */
export interface Assignment {
  requestId: string;
  resourceId: string;
  startAt: string;
  endAt: string;
  partySize: number;
  score: number;
  /** Wyjaśnienie po polsku. */
  reason: string;
  /** Rozszerzenie: identyfikator obiektu (ułatwia UI). */
  facilityId?: string;
  /** Rozszerzenie: koszt dla grupy w groszach (wyliczony, demo). */
  priceGrosze?: number;
  /**
   * Rozszerzenie: żądany czas gry w minutach. W EXACT_SLOTS slot (startAt–endAt) może być dłuższy;
   * osobo-minuty liczymy z servedMinutes, nie z długości slotu.
   */
  servedMinutes?: number;
}

export type UnassignedReason =
  | 'NO_COMPATIBLE_RESOURCE'
  | 'OUTSIDE_WINDOW'
  | 'CAPACITY'
  | 'BUDGET'
  | 'CONFLICT'
  | 'NO_FEASIBLE_ASSIGNMENT';

/** Zgodne z kontraktem v1: Unassigned. */
export interface Unassigned {
  requestId: string;
  reason: UnassignedReason;
  /** Rozszerzenie: wyjaśnienie po polsku. */
  message?: string;
}

export type SearchMode = 'EXACT' | 'HEURISTIC';

/** Zgodne z kontraktem v1: Metrics (+ addytywne rozszerzenia). */
export interface Metrics {
  assignedRequests: number;
  totalRequests: number;
  assignedPersonMinutes: number;
  baselineAssignedRequests?: number;
  runtimeMs: number;
  /** Rozszerzenie */
  baselineAssignedPersonMinutes?: number;
  /** Rozszerzenie */
  objective?: Objective;
  /** Rozszerzenie */
  slotMode?: 'WINDOWS' | 'EXACT_SLOTS';
  /** Rozszerzenie: liczba żądań, którym odcięto kandydatów limitem (0 = obie metody widziały pełny zbiór). */
  truncatedRequests?: number;
  /** Rozszerzenie: EXACT = przeszukiwanie zakończone (optimum względem zbioru kandydatów). */
  searchMode?: SearchMode;
  /** Rozszerzenie: true tylko gdy branch-and-bound przeszedł całą przestrzeń kandydatów. */
  provenOptimal?: boolean;
  /** Rozszerzenie */
  nodesExplored?: number;
  /** Rozszerzenie */
  totalScore?: number;
}

export interface OptimizerResult {
  assignments: Assignment[];
  unassigned: Unassigned[];
  metrics: Metrics;
}
