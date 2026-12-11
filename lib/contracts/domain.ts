/**
 * SPORTGRID — typy domenowe kontraktu HTTP v1 (v0.2). Właściciel: Agent 2.
 * Wszystkie daty: ISO 8601 UTC (string). Kwoty: grosze (int). ID: string. JSON camelCase.
 * Zmiany łamiące kontrakt tylko po wspólnej akceptacji. Pola oznaczone [v0.2+] są addytywne.
 */

export type Role = "RESIDENT" | "SCHOOL" | "OPERATOR" | "MUNICIPAL";
/** OTHER [v0.3] — obiekt skonfigurowany przez operatora (np. kort, ścianka wspinaczkowa). */
export type FacilityKind = "PITCH" | "HALL" | "POOL" | "OTHER";
export type FacilityStatus = "ACTIVE" | "MAINTENANCE" | "DISABLED";
export type BookingMode = "INSTANT" | "GROUPS_ONLY";
export type ResourceMode = "EXCLUSIVE" | "CAPACITY";
export type BlockType = "SCHOOL" | "OPERATOR" | "MAINTENANCE";
export type BookingStatus = "HOLD" | "CONFIRMED" | "CANCELLED" | "EXPIRED" | "COMPLETED";
export type DeviceKind = "LOCK" | "GATE" | "TURNSTILE" | "LIGHT" | "SENSOR";
export type DoorState = "OPEN" | "CLOSED" | "UNKNOWN";
export type CommandStatus = "PENDING" | "ACKED" | "FAILED" | "EXPIRED";
export type Severity = "INFO" | "WARNING" | "CRITICAL";
export type DemandStatus = "OPEN" | "FULFILLED" | "UNFULFILLED" | "WITHDRAWN";

/** Sporty używane w seedzie i w optymalizatorze (słownik zamknięty na MVP). */
export const SPORTS = [
  "FOOTBALL",
  "FUTSAL",
  "BASKETBALL",
  "VOLLEYBALL",
  "BADMINTON",
  "FITNESS",
  "SWIMMING",
] as const;
/**
 * Znane kody sportów (seed). [v0.3] Operator może skonfigurować nowy kod (wielkie litery, np. TENNIS),
 * dlatego typ jest otwarty — UI powinien mieć etykietę zapasową (SPORT_LABEL[s] ?? s).
 */
export type Sport = (typeof SPORTS)[number] | (string & {});
export const SPORT_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,29}$/;

export interface User {
  id: string;
  role: Role;
  displayName: string;
  schoolId?: string | null;
  /** [v0.2+] grupa sportowa, do której należy mieszkaniec */
  groupId?: string | null;
}

/** [v0.2+] Szkoła — gospodarz obiektu. Dane fikcyjne. */
export interface School {
  id: string;
  name: string;
  shortName: string;
  district: string;
  addressLabel: string;
  rules: SchoolRules;
  /** [v0.5] "way/291677814" dla szkół z OSM; null dla pilota */
  osmRef: string | null;
}

export interface SchoolRules {
  /** Okno MOSiR w dni robocze, lokalny czas Europe/Warsaw "HH:MM" */
  weekdayFrom: string;
  weekdayTo: string;
  /** null = szkoła nie udostępnia obiektu w weekend */
  weekendFrom: string | null;
  weekendTo: string | null;
  /** Minimalne wyprzedzenie rezerwacji w godzinach */
  minNoticeHours: number;
  /** Czy obiekt jest zamknięty w ferie/wakacje (informacyjne) */
  closedDuringHolidays: boolean;
  notes: string;
}

export interface FacilityRules {
  maxPeople: number;
  requiresStaff: boolean;
  bufferMinutes: number;
  bookingMode: BookingMode;
}

export interface Zone {
  id: string;
  name: string;
}

export interface Resource {
  id: string;
  facilityId: string;
  name: string;
  mode: ResourceMode;
  capacity: number;
  /** EXCLUSIVE: cena za cały slot; CAPACITY: cena za osobę */
  priceGrossGrosze: number;
  durationMinutes: number;
  requiredZoneIds: string[];
  /** [v0.2+] dyscypliny możliwe na zasobie */
  sports: Sport[];
}

export interface Facility {
  id: string;
  schoolId: string;
  name: string;
  kind: FacilityKind;
  status: FacilityStatus;
  /** [v0.2+] np. powód serwisu */
  statusReason?: string | null;
  addressLabel: string;
  coordinates?: { lat: number; lng: number } | null;
  timezone: "Europe/Warsaw";
  rules: FacilityRules;
  /** [v0.2+] informacje o dostępności (OzN itp.) */
  accessibility: Record<string, boolean | string>;
  resources: Resource[];
  zones: Zone[];
  /** [v0.5] krótka nazwa do pinów/listy (np. "Basen SP 23"); null = UI wylicza sama */
  shortName: string | null;
  /** [v0.5] skąd pochodzą dane obiektu (pilot / OSM) — zawsze obecne */
  origin: FacilityOrigin;
  /** [v0.5] pierwsze widoczne zdjęcie w efektywnej kolejności; null = brak (UI: placeholder) */
  cover: FacilityPhoto | null;
}

export interface Slot {
  resourceId: string;
  startAt: string;
  endAt: string;
  remainingCapacity: number;
  /** Cena za cały slot (EXCLUSIVE) lub za podany partySize (CAPACITY) */
  priceGrosze: number;
}

export interface ScheduleBlock {
  id: string;
  resourceId: string;
  startAt: string;
  endAt: string;
  type: BlockType;
  reason: string;
}

export interface Booking {
  id: string;
  /** "anonymized" gdy odbiorca nie ma prawa znać właściciela */
  userId: string;
  resourceId: string;
  startAt: string;
  endAt: string;
  partySize: number;
  amountGrosze: number;
  status: BookingStatus;
  holdExpiresAt?: string | null;
  createdAt: string;
  /** [v0.2+] */
  groupId?: string | null;
  /** [v0.2+] */
  cancelReason?: string | null;
}

export interface Ticket {
  bookingId: string;
  validFrom: string;
  validUntil: string;
  code: string;
  authorizedZoneIds: string[];
}

export interface Device {
  id: string;
  facilityId: string;
  zoneId: string;
  kind: DeviceKind;
  online: boolean;
  batteryPercent?: number | null;
  lastSeenAt: string | null;
  /** Stan czujnika drzwi — NIE to samo co ACK impulsu */
  doorState: DoorState;
  capabilities: string[];
  /** [v0.2+] */
  name?: string;
  /** [v0.2+] VIRTUAL = wbudowany mock adapter backendu; HTTP_POLL = symulator/ESP32 */
  adapter?: "VIRTUAL" | "HTTP_POLL";
}

export interface Event {
  id: string;
  facilityId: string;
  type: string;
  severity: Severity;
  timestamp: string;
  actorId?: string | null;
  bookingId?: string | null;
  deviceId?: string | null;
  message: string;
  metadata: Record<string, unknown>;
}

export interface DemandRequest {
  id: string;
  requestedSport: Sport;
  earliestStart: string;
  latestEnd: string;
  durationMinutes: number;
  partySize: number;
  preferredFacilityIds: string[];
  maxPriceGrosze?: number | null;
  flexibilityMinutes: number;
  createdAt: string;
  /** [v0.2+] */
  userId?: string | null;
  /** [v0.2+] */
  groupId?: string | null;
  /** [v0.2+] */
  status?: DemandStatus;
  /** [v0.2+] */
  unfulfilledReason?: string | null;
}

/** [v0.2+] Grupa sportowa (dane fikcyjne). */
export interface SportsGroup {
  id: string;
  name: string;
  sport: Sport;
  size: number;
  leaderId: string;
}

export interface Assignment {
  requestId: string;
  resourceId: string;
  startAt: string;
  endAt: string;
  partySize: number;
  score: number;
  reason: string;
}

export type UnassignedReason =
  | "NO_COMPATIBLE_RESOURCE"
  | "OUTSIDE_WINDOW"
  | "CAPACITY"
  | "BUDGET"
  | "CONFLICT"
  | "NO_FEASIBLE_ASSIGNMENT";

export interface Unassigned {
  requestId: string;
  reason: UnassignedReason | string;
}

export interface Metrics {
  assignedRequests: number;
  totalRequests: number;
  assignedPersonMinutes: number;
  baselineAssignedRequests?: number;
  runtimeMs: number;
}

/** [v0.2+] Metadane pochodzenia danych — UI ma oznaczać dane jako demo. */
export interface DataSourceInfo {
  dataSource: "SYNTHETIC_DEMO";
  disclaimer: string;
  seed: number | null;
  anchorDate: string | null;
  generatedAt: string | null;
  serverNow: string;
  /** REAL = zegar systemowy; DEMO_OFFSET = kontrolowany zegar demo (UI powinien to oznaczyć) */
  clockMode: "REAL" | "DEMO_OFFSET" | "TEST";
  /** [v0.3] chwila zrzutu seeda (kotwica 08:00 Europe/Warsaw) — „teraz” zbioru danych */
  snapshotAt?: string | null;
  /** [v0.3] true = zegar serwera jest PRZED chwilą zrzutu: część historii wyglądałaby na przyszłość — ustaw DEMO_CLOCK_START */
  clockBeforeSnapshot?: boolean;
}

// ---------- [v0.5] Prawdziwe obiekty (OSM) i zdjęcia (Commons / OSM / zarządca) ----------

/** PILOT = 5 obiektów pilotażu (seed); OSM = obiekty z importu OpenStreetMap. */
export type FacilitySource = "PILOT" | "OSM";
/** OWNER = zdjęcie wgrane przez zarządcę — zawsze przed zewnętrznymi. */
export type PhotoSource = "WIKIMEDIA" | "OSM" | "OWNER";

/** Atrybucja ODbL — jedna stała, żeby każdy ekran pokazywał identyczny tekst i link. */
export const OSM_ATTRIBUTION = {
  label: "© Współtwórcy OpenStreetMap",
  url: "https://www.openstreetmap.org/copyright",
  licence: "ODbL 1.0",
} as const;

/** Etykieta dla godzin i cen prawdziwych obiektów (wymyślone na potrzeby demo). */
export const DEMO_DATA_LABEL = "dane demonstracyjne";

export interface FacilityOrigin {
  source: FacilitySource;
  /** "way/179049292" — tylko OSM */
  osmRef: string | null;
  /** https://www.openstreetmap.org/way/179049292 */
  osmUrl: string | null;
  /** "Godziny i ceny: dane demonstracyjne (nie pochodzą od szkoły)." — null dla pilota */
  dataNote: string | null;
  /** false = adres niezweryfikowany (pokazujemy „Lublin” + współrzędne) */
  addressVerified: boolean;
}

export interface PhotoAttribution {
  /** Zwykły tekst, nigdy HTML. */
  author: string;
  /** np. "CC BY-SA 4.0" */
  licence: string;
  licenceUrl: string | null;
  /** strona pliku na Commons / obiekt OSM */
  sourceUrl: string | null;
}

export interface FacilityPhoto {
  id: string;
  facilityId: string;
  source: PhotoSource;
  /** zewnętrzny thumb (upload.wikimedia.org) albo "/api/v1/facilities/:id/photos/:photoId/raw?v=<sha8>" */
  url: string;
  width: number;
  height: number;
  alt: string;
  /** np. "Budynek szkoły (nie sam obiekt)" */
  caption: string | null;
  /** null dla OWNER → UI pokazuje „Zdjęcie: zarządca obiektu” */
  attribution: PhotoAttribution | null;
  position: number;
  /** W odpowiedziach publicznych zawsze false (ukryte widzi tylko zarządca przy ?all=1). */
  hidden: boolean;
  createdAt: string;
}

/** Limity wgrywania zdjęć zarządcy — wspólne dla walidacji w przeglądarce i na serwerze. */
export const PHOTO_LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  maxOwnerPhotos: 12,
  mimes: ["image/jpeg", "image/png", "image/webp"],
  minSide: 200,
  maxSide: 8000,
} as const;

/** Pochodzenie dla obiektów pilotażu — mappery kopiują je ({ ...PILOT_ORIGIN }) dla każdego wiersza PILOT. */
export const PILOT_ORIGIN: Readonly<FacilityOrigin> = {
  source: "PILOT",
  osmRef: null,
  osmUrl: null,
  dataNote: null,
  addressVerified: true,
};
