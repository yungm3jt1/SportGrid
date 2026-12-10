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
import { SPORTS } from "./domain";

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
  kind: z.enum(["PITCH", "HALL", "POOL"]).optional(),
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
});

export const HeartbeatBody = z.object({
  doorState: z.enum(["OPEN", "CLOSED", "UNKNOWN"]),
  // urządzenia mogą raportować ułamki (np. 86.99) — backend zaokrągla
  batteryPercent: z.number().min(0).max(100).optional(),
  firmwareVersion: z.string().max(50).optional(),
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
  requestedSport: z.enum(SPORTS),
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
  command: { id: string; type: "UNLOCK"; expiresAt: string } | null;
  serverNow: string;
};
export type AckResponse = { status: "ACKED" | "FAILED" };
export type HeartbeatResponse = { serverNow: string };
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
