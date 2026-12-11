/**
 * Kontrakt HTTP v1 — schematy wejścia (Zod) i kształty odpowiedzi.
 * Base: /api/v1. Błędy: { error: { code, message, details? } }.
 * Endpointy oznaczone [v0.2+] są addytywne (nie łamią v1).
 */
import { z } from "zod";
import type {
  Booking,
  DataSourceInfo,
  DemandRequest,
  Device,
  Event,
  Facility,
  ScheduleBlock,
  School,
  Slot,
  SportsGroup,
  Ticket,
  User,
  CommandStatus,
  DoorState,
} from "./domain";
import { SPORT_CODE_PATTERN } from "./domain";
import { AckOutputReport, ESP32_PRESET, HeartbeatOutputReport, MAX_OUTPUTS_PER_DEVICE, OutputInputBody } from "./control";
import type { ControlOutput, DeviceOutputCommandWire } from "./control";

// ---------- Błędy ----------

export const ERROR_CODES = {
  VALIDATION: 422,
  BAD_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  SLOT_TAKEN: 409,
  CAPACITY_EXCEEDED: 409,
  SCHEDULE_CONFLICT: 409,
  INVALID_STATE: 409,
  IDEMPOTENCY_MISMATCH: 409,
  HOLD_EXPIRED: 410,
  COMMAND_EXPIRED: 410,
  RATE_LIMITED: 429,
  /** [v0.5] plik zdjęcia ponad PHOTO_LIMITS.maxBytes */
  PAYLOAD_TOO_LARGE: 413,
  DEVICE_OFFLINE: 503,
  OPTIMIZER_UNAVAILABLE: 503,
  INTERNAL: 500,
} as const;
export type ErrorCode = keyof typeof ERROR_CODES;

export interface ApiError {
  error: { code: ErrorCode; message: string; details?: Record<string, unknown> };
}

// ---------- Wspólne ----------

const isoUtc = z.iso.datetime({ offset: true });
const id = z.string().min(1).max(100);

// ---------- Wejścia ----------

export const DemoLoginBody = z.object({ userId: id });

export const FacilitiesQuery = z.object({
  kind: z.enum(["PITCH", "HALL", "POOL", "OTHER"]).optional(),
  schoolId: id.optional(),
});

export const AvailabilityQuery = z.object({
  facilityId: id,
  from: isoUtc,
  to: isoUtc,
  partySize: z.coerce.number().int().min(1).max(500).default(1),
});

export const ScheduleQuery = z.object({
  facilityId: id,
  from: isoUtc,
  to: isoUtc,
});

export const CreateBlockBody = z.object({
  resourceId: id,
  startAt: isoUtc,
  endAt: isoUtc,
  type: z.enum(["SCHOOL", "OPERATOR", "MAINTENANCE"]),
  reason: z.string().min(1).max(300),
});

export const HoldBody = z.object({
  resourceId: id,
  startAt: isoUtc,
  endAt: isoUtc,
  partySize: z.number().int().min(1).max(500),
  /** [v0.2+] rezerwacja w imieniu grupy (tylko lider grupy) */
  groupId: id.optional(),
});

export const PayBody = z.object({
  mockPaymentResult: z.enum(["SUCCESS", "FAILURE"]),
  /** Alternatywa dla nagłówka Idempotency-Key */
  requestId: z.string().min(8).max(100).optional(),
});

export const BookingsQuery = z.object({
  from: isoUtc.optional(),
  to: isoUtc.optional(),
  /** [v0.2+] */
  facilityId: id.optional(),
  /** [v0.2+] */
  status: z.enum(["HOLD", "CONFIRMED", "CANCELLED", "EXPIRED", "COMPLETED"]).optional(),
  /** [v0.2+] domyślnie 200, max 1000 */
  limit: z.coerce.number().int().min(1).max(1000).default(200),
});

export const CancelBody = z.object({ reason: z.string().max(300).optional() });

export const UnlockBody = z.object({
  bookingId: id,
  deviceId: id,
  requestId: z.string().min(8).max(100),
});

export const DevicesQuery = z.object({ facilityId: id.optional() });

export const AckBody = z.object({
  result: z.enum(["SUCCESS", "FAILURE"]),
  doorState: z.enum(["OPEN", "CLOSED", "UNKNOWN"]).optional(),
  reason: z.string().max(200).optional(),
  /** [v0.4] ESP32: stan wyjścia GPIO po wykonaniu polecenia SET_OUTPUT/PULSE_SERVO (zgłoszony, nie zweryfikowany) */
  output: AckOutputReport.optional(),
});

export const HeartbeatBody = z.object({
  doorState: z.enum(["OPEN", "CLOSED", "UNKNOWN"]),
  // urządzenia mogą raportować ułamki (np. 86.99) — backend zaokrągla
  batteryPercent: z.number().min(0).max(100).optional(),
  firmwareVersion: z.string().max(50).optional(),
  // [v0.4] ESP32 CONTROL — wszystkie pola opcjonalne, stare ciało nadal poprawne
  protocolVersion: z.number().int().min(1).max(99).optional(),
  configVersion: z.string().max(40).nullable().optional(),
  configError: z.string().max(200).nullable().optional(),
  uptimeS: z.number().int().min(0).optional(),
  rssi: z.number().int().min(-150).max(0).optional(),
  ip: z.string().max(64).optional(),
  freeHeap: z.number().int().min(0).optional(),
  outputs: z.array(HeartbeatOutputReport).max(MAX_OUTPUTS_PER_DEVICE).optional(),
});

export const EventsQuery = z.object({
  facilityId: id.optional(),
  since: isoUtc.optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  /** [v0.2+] */
  severity: z.enum(["INFO", "WARNING", "CRITICAL"]).optional(),
});

export const DemandRequestInput = z.object({
  id: id,
  requestedSport: z.string().regex(SPORT_CODE_PATTERN),
  earliestStart: isoUtc,
  latestEnd: isoUtc,
  durationMinutes: z.number().int().min(15).max(480),
  partySize: z.number().int().min(1).max(500),
  preferredFacilityIds: z.array(id).max(10).default([]),
  maxPriceGrosze: z.number().int().min(0).nullable().optional(),
  flexibilityMinutes: z.number().int().min(0).max(24 * 60).default(0),
  createdAt: isoUtc,
  groupId: id.nullable().optional(),
  userId: id.nullable().optional(),
});

export const RecommendBody = z.object({
  requests: z.array(DemandRequestInput).max(500),
  from: isoUtc,
  to: isoUtc,
});

export const OptimizerRequestsQuery = z.object({
  status: z.enum(["OPEN", "FULFILLED", "UNFULFILLED", "WITHDRAWN"]).optional(),
  from: isoUtc.optional(),
  to: isoUtc.optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
});

export const BenchmarkQuery = z.object({
  from: isoUtc.optional(),
  to: isoUtc.optional(),
});

export const ReportSummaryQuery = z.object({
  from: isoUtc,
  to: isoUtc,
  facilityId: id.optional(),
});

export const CountEventBody = z.object({
  eventId: z.string().min(8).max(100),
  observedAt: isoUtc,
  direction: z.enum(["IN", "OUT"]),
  confidence: z.number().min(0).max(1),
});

// ---------- Wyjścia ----------

export type MeResponse = User;
export type FacilitiesResponse = { items: Facility[] };
export type AvailabilityResponse = { items: Slot[] };
export type ScheduleResponse = { blocks: ScheduleBlock[]; bookings: Booking[] };
export type CreateBlockResponse = ScheduleBlock;
export type HoldResponse = { booking: Booking; serverNow: string };
export type PayResponse = { booking: Booking; ticket?: Ticket };
export type BookingsResponse = { items: Booking[] };
export type TicketResponse = Ticket;
export type CancelResponse = { booking: Booking; accessRevoked: boolean };
export type UnlockResponse = { commandId: string; status: "PENDING"; expiresAt: string };
export type CommandStatusResponse = {
  commandId: string;
  status: CommandStatus;
  ackAt?: string | null;
  reason?: string | null;
  /** [v0.2+] stan czujnika zgłoszony przy ACK; "Drzwi otwarte" tylko gdy OPEN */
  reportedDoorState?: DoorState | null;
};
export type DevicesResponse = { items: Device[] };
export type NextCommandResponse = {
  /** [v0.4] polecenia wyjść (SET_OUTPUT/PULSE_SERVO) tylko dla `?v=2` */
  command: { id: string; type: "UNLOCK"; expiresAt: string } | DeviceOutputCommandWire | null;
  serverNow: string;
  /** [v0.4] tylko `?v=2` — urządzenie pobiera /config, gdy różny od zastosowanego */
  configVersion?: string;
};
export type AckResponse = { status: "ACKED" | "FAILED" };
export type HeartbeatResponse = { serverNow: string; /** [v0.4] */ configVersion?: string };
export type EventsResponse = { items: Event[] };
export type CountEventResponse = { accepted: true };

// [v0.2+]
export type MetaResponse = DataSourceInfo;
export type SchoolsResponse = { items: School[] };
export type GroupsResponse = { items: SportsGroup[] };
export type OptimizerRequestsResponse = { items: DemandRequest[] };

export interface FacilityDaySummary {
  facilityId: string;
  /** Dzień lokalny Europe/Warsaw, YYYY-MM-DD */
  date: string;
  bookings: number;
  completedOrConfirmed: number;
  cancelled: number;
  expired: number;
  participants: number;
  bookedMinutes: number;
  /** Minuty w oknach operatora (MOSiR) dla zasobów obiektu */
  availableMinutes: number;
  revenueGrosze: number;
  refundedGrosze: number;
}

export interface ReportSummaryResponse {
  dataSource: "SYNTHETIC_DEMO";
  from: string;
  to: string;
  totals: {
    bookings: number;
    completedOrConfirmed: number;
    cancelled: number;
    expired: number;
    participants: number;
    bookedMinutes: number;
    availableMinutes: number;
    /** bookedMinutes / availableMinutes (EXCLUSIVE + sesje CAPACITY liczone raz) */
    utilization: number;
    revenueGrosze: number;
    refundedGrosze: number;
    unfulfilledRequests: number;
    deviceIncidents: number;
  };
  byFacilityDay: FacilityDaySummary[];
}

// ---------- [v0.3] Konfiguracja obiektów (tylko OPERATOR) ----------
// Pozwala dodać nowy obiekt sportowy bez zmian w kodzie: szkoła → obiekt + strefy → zasoby → godziny → urządzenia.

const slugId = z.string().regex(/^[a-z0-9][a-z0-9-]{2,39}$/, "ID: małe litery, cyfry i '-', 3–40 znaków");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Godzina w formacie HH:MM");
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data w formacie YYYY-MM-DD");

export const CreateSchoolBody = z.object({
  id: slugId.optional(),
  name: z.string().min(3).max(200),
  shortName: z.string().min(2).max(40),
  district: z.string().min(2).max(120),
  addressLabel: z.string().min(3).max(200),
  rules: z.object({
    weekdayFrom: hhmm,
    weekdayTo: hhmm,
    weekendFrom: hhmm.nullable(),
    weekendTo: hhmm.nullable(),
    minNoticeHours: z.number().min(0).max(168),
    closedDuringHolidays: z.boolean(),
    notes: z.string().max(500).default(""),
  }),
});

export const ZoneInput = z.object({ id: slugId.optional(), name: z.string().min(2).max(120) });

export const CreateFacilityBody = z.object({
  id: slugId.optional(),
  schoolId: slugId,
  name: z.string().min(3).max(200),
  kind: z.enum(["PITCH", "HALL", "POOL", "OTHER"]),
  addressLabel: z.string().min(3).max(200),
  coordinates: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable().optional(),
  rules: z.object({
    maxPeople: z.number().int().min(1).max(500),
    /** nadzór (np. ratownik/instruktor): sloty tylko w oknach z personelem — okna godzin = dyżur */
    requiresStaff: z.boolean().default(false),
    bufferMinutes: z.number().int().min(0).max(120).default(0),
    bookingMode: z.enum(["INSTANT", "GROUPS_ONLY"]).default("INSTANT"),
  }),
  accessibility: z.record(z.string(), z.union([z.boolean(), z.string().max(300)])).default({}),
  zones: z.array(ZoneInput).min(1).max(20),
  /** nowy obiekt startuje jako DISABLED, dopóki operator nie skonfiguruje zasobów i godzin (PATCH status) */
  status: z.enum(["ACTIVE", "MAINTENANCE", "DISABLED"]).default("DISABLED"),
});

export const UpdateFacilityBody = z
  .object({
    name: z.string().min(3).max(200),
    status: z.enum(["ACTIVE", "MAINTENANCE", "DISABLED"]),
    statusReason: z.string().max(300).nullable(),
    rules: z
      .object({
        maxPeople: z.number().int().min(1).max(500),
        requiresStaff: z.boolean(),
        bufferMinutes: z.number().int().min(0).max(120),
        bookingMode: z.enum(["INSTANT", "GROUPS_ONLY"]),
      })
      .partial(),
  })
  .partial();

export const CreateZonesBody = z.object({ zones: z.array(ZoneInput).min(1).max(20) });

export const CreateResourceBody = z.object({
  id: slugId.optional(),
  name: z.string().min(2).max(120),
  /** EXCLUSIVE = cały zasób dla jednej rezerwacji; CAPACITY = wiele rezerwacji do limitu osób */
  mode: z.enum(["EXCLUSIVE", "CAPACITY"]),
  capacity: z.number().int().min(1).max(500),
  /** EXCLUSIVE: za slot; CAPACITY: za osobę. 0 = bezpłatne */
  priceGrossGrosze: z.number().int().min(0).max(10_000_000),
  /** długość slotu */
  durationMinutes: z.number().int().min(15).max(240),
  requiredZoneIds: z.array(slugId.or(z.string().regex(/^[a-z0-9-]{3,60}$/))).min(1).max(10),
  sports: z.array(z.string().regex(SPORT_CODE_PATTERN)).min(1).max(20),
});

export const OpeningHoursBody = z.object({
  /** domyślnie wszystkie zasoby obiektu */
  resourceIds: z.array(z.string().min(1).max(100)).max(50).optional(),
  from: ymd,
  /** włącznie; maksymalnie 92 dni */
  to: ymd,
  weekly: z
    .array(
      z.object({
        /** 1 = poniedziałek … 7 = niedziela */
        weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
        from: hhmm,
        to: hhmm,
      }),
    )
    .min(1)
    .max(14),
  reason: z.string().min(1).max(200).default("Okno MOSiR (konfiguracja operatora)"),
});

export const CreateDeviceBody = z.object({
  id: z.string().regex(/^dev-[a-z0-9-]{3,56}$/).optional(),
  zoneId: z.string().min(1).max(100),
  name: z.string().min(2).max(120),
  kind: z.enum(["LOCK", "GATE", "TURNSTILE", "LIGHT", "SENSOR"]),
  /** VIRTUAL = wbudowany mock; HTTP_POLL = symulator/ESP32 z tokenem (zwracanym JEDNORAZOWO) */
  adapter: z.enum(["VIRTUAL", "HTTP_POLL"]),
  capabilities: z.array(z.enum(["UNLOCK", "DOOR_SENSOR", "COUNT", "LIGHT"])).min(1).max(4),
  /** [v0.4] wyjścia ESP32 (GPIO) — tylko HTTP_POLL */
  outputs: z.array(OutputInputBody).max(MAX_OUTPUTS_PER_DEVICE).optional(),
  /** [v0.4] gdy brak `outputs`: LED GPIO 4 + serwo SG90 GPIO 18 */
  preset: z.literal(ESP32_PRESET).optional(),
});

/** Odpowiedź utworzenia/rotacji tokenu urządzenia HTTP_POLL — token pokazywany tylko raz, w bazie wyłącznie hash */
export interface DeviceProvisionResponse {
  device: import("./domain").Device & { /** [v0.4] */ outputs?: ControlOutput[] };
  deviceToken?: string;
  /** [v0.4] wyjścia urządzenia (GPIO) */
  outputs?: ControlOutput[];
}

export interface OpeningHoursResponse {
  created: number;
  skippedExisting: number;
  resourceIds: string[];
}

// ---------- [v0.5] Zdjęcia obiektów ----------
// Kolejność efektywna: widoczne OWNER (wg position), potem widoczne zewnętrzne (wg position).

/** GET /facilities/:id/photos — canManage z sesji (UI chowa akcje, serwer i tak egzekwuje). */
export type FacilityPhotosResponse = { items: import("./domain").FacilityPhoto[]; canManage: boolean };
/** all=1 → także ukryte, tylko dla zarządcy (inaczej 401/403) */
export const PhotoListQuery = z.object({ all: z.enum(["1"]).optional() });
/** PATCH /facilities/:id/photos/:photoId */
export const UpdatePhotoBody = z
  .object({
    hidden: z.boolean().optional(),
    alt: z.string().trim().min(1).max(200).optional(),
    caption: z.string().trim().max(200).nullable().optional(),
  })
  .strict();
/** POST /facilities/:id/photos/order — dokładnie zbiór id zdjęć OWNER obiektu */
export const ReorderPhotosBody = z.object({ ids: z.array(z.string().min(1)).max(24) }).strict();
/** POST /facilities/:id/photos/revert — usuwa wszystkie zdjęcia OWNER i odkrywa zewnętrzne */
export const RevertPhotosBody = z.object({ confirm: z.literal(true) }).strict();
export type ReorderPhotosResponse = FacilityPhotosResponse;
export type RevertPhotosResponse = FacilityPhotosResponse;
export type DeletePhotoResponse = { ok: true };
/** Limity wgrywania — definicja w domain.ts (bez Zod, więc przeglądarka importuje ją tanio). */
export { PHOTO_LIMITS } from "./domain";
