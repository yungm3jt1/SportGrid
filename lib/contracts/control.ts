/**
 * [v0.4] SPORTGRID CONTROL — kontrakt sterowania wyjściami ESP32 (LED = oświetlenie, serwo SG90 = zamek).
 * Addytywne względem v1: stare urządzenia/symulator nie widzą tych pól ani komend (patrz `?v=2`).
 *
 * Zasady widoczne w typach:
 *  - `reportedState` = stan wyjścia GPIO ZGŁOSZONY przez ESP32 (heartbeat/ACK), nie pomiar fizyczny.
 *  - `verifiedState` = stan z niezależnego czujnika (`sensorGpio`); null = niezweryfikowany.
 *  - Sukces fizyczny tylko przy `status = "ACKED"` (potwierdzenie urządzenia) — UI nigdy nie zakłada sukcesu.
 *  - Energia: wyłącznie SZACUNEK z mocy nominalnej i ceny wpisanych przez operatora.
 */
import { z } from "zod";
import type { Device } from "./domain";

// ---------- Słowniki ----------

export type OutputKind = "LIGHT" | "SERVO_ACCESS";
export type OutputAction = "SET_OUTPUT" | "PULSE_SERVO";
export type DeviceCommandStatus = "REQUESTED" | "DELIVERED" | "ACKED" | "FAILED" | "EXPIRED";
export type CommandSource = "MANUAL" | "AUTOMATION";
/** BOOKING [v0.5]: zapal przy check-inie (pierwsze otwarcie z biletu), zgaś N min po końcu rezerwacji, gdy obiekt wolny. */
export type AutomationKind = "SCHEDULE" | "RULE" | "BOOKING";
export type AutomationRunResult = "PENDING" | "ACKED" | "FAILED" | "EXPIRED" | "SKIPPED";
export type AutomationTrigger = "SCHEDULE" | "RULE" | "MANUAL_TEST" | "CHECK_IN" | "BOOKING_END";
export type ReportedOutputState = "ON" | "OFF" | "LOCKED" | "UNLOCKED" | "UNKNOWN";
export type VerifiedOutputState = "ACTIVE" | "INACTIVE";

/** Klasyczne piny flash ESP32 — nigdy jako wyjście (reset/zawieszenie modułu). */
export const RESERVED_GPIOS = [6, 7, 8, 9, 10, 11] as const;
/** Klasyczne ESP32: GPIO 34–39 są tylko wejściami (brak sterownika wyjścia i pull-upu) — ani wyjście, ani czujnik INPUT_PULLUP. */
export const INPUT_ONLY_GPIOS = [34, 35, 36, 37, 38, 39] as const;
export const MAX_OUTPUTS_PER_DEVICE = 8;
/** Preset rejestracji: LED na GPIO 4 + serwo SG90 na GPIO 18. */
export const ESP32_PRESET = "ESP32_LED_SERVO" as const;

/** Statusy, w których polecenie „jest w drodze” — blokują kolejne polecenie na tym samym wyjściu. */
export const NON_TERMINAL_COMMAND_STATUSES: readonly DeviceCommandStatus[] = ["REQUESTED", "DELIVERED"];

export const ENERGY_ESTIMATE_LABEL = "Szacunek — nie pomiar";

// ---------- Wejścia (Zod) ----------

const gpio = z.number().int().min(0).max(48);
const requestId = z.string().min(8).max(100);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Godzina w formacie HH:MM");
const isoUtc = z.iso.datetime({ offset: true });
const idStr = z.string().min(1).max(100);

export const OutputInputBody = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{1,23}$/, "Klucz: małe litery, cyfry, '_', 2–24 znaki"),
  kind: z.enum(["LIGHT", "SERVO_ACCESS"]),
  label: z.string().min(2).max(80),
  gpio,
  activeHigh: z.boolean().optional(),
  servoClosedDeg: z.number().int().min(0).max(180).optional(),
  servoOpenDeg: z.number().int().min(0).max(180).optional(),
  pulseMs: z.number().int().min(500).max(10_000).optional(),
  sensorGpio: gpio.nullable().optional(),
  nominalPowerW: z.number().min(0).max(100_000).optional(),
  enabled: z.boolean().optional(),
});
export type OutputInput = z.input<typeof OutputInputBody>;

/** PATCH wyjścia: klucz niezmienny (firmware adresuje wyjście po kluczu), rodzaj też — bezpieczniej utworzyć nowe. */
export const OutputPatchBody = OutputInputBody.omit({ key: true, kind: true }).partial();
export type OutputPatch = z.input<typeof OutputPatchBody>;

/** Polecenie operatora. requestId może przyjść nagłówkiem Idempotency-Key (wtedy w body opcjonalny). */
export const ControlCommandBody = z.discriminatedUnion("action", [
  z.object({ action: z.literal("SET_OUTPUT"), state: z.enum(["ON", "OFF"]), requestId: requestId.optional() }),
  z.object({
    action: z.literal("PULSE_SERVO"),
    requestId: requestId.optional(),
    durationMs: z.number().int().min(500).max(10_000).optional(),
  }),
]);
export type ControlCommandInput = z.input<typeof ControlCommandBody>;

export const ControlDevicesQuery = z.object({ facilityId: idStr.optional() });

export const ControlCommandsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  status: z.enum(["REQUESTED", "DELIVERED", "ACKED", "FAILED", "EXPIRED"]).optional(),
});

export const AutomationsQuery = z.object({ deviceId: idStr.optional() });

export const CreateAutomationBody = z.object({
  outputId: idStr,
  name: z.string().min(2).max(80),
  kind: z.enum(["SCHEDULE", "RULE", "BOOKING"]),
  timeOfDay: hhmm.optional(),
  onLongerThanMin: z.number().int().min(1).max(1440).optional(),
  /** BOOKING: minuty po końcu rezerwacji (0–240), domyślnie 5 */
  offAfterBookingMin: z.number().int().min(0).max(240).optional(),
  requireNoBooking: z.boolean().optional(),
  baselineOnMin: z.number().int().min(1).max(1440).optional(),
  enabled: z.boolean().optional(),
});
export type CreateAutomationInput = z.input<typeof CreateAutomationBody>;

export const UpdateAutomationBody = z
  .object({
    name: z.string().min(2).max(80),
    timeOfDay: hhmm.nullable(),
    onLongerThanMin: z.number().int().min(1).max(1440).nullable(),
    offAfterBookingMin: z.number().int().min(0).max(240).nullable(),
    requireNoBooking: z.boolean(),
    baselineOnMin: z.number().int().min(1).max(1440),
    enabled: z.boolean(),
  })
  .partial();
export type UpdateAutomationInput = z.input<typeof UpdateAutomationBody>;

export const RunAutomationBody = z.object({ requestId });

export const RunsQuery = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) });

export const EnergyQuery = z.object({ deviceId: idStr.optional(), from: isoUtc.optional(), to: isoUtc.optional() });

export const EnergySettingsBody = z.object({
  pricePlnPerKwh: z.number().min(0.01).max(20),
  /** opcjonalny kontekst do dziennika zdarzeń (Event wymaga obiektu) */
  deviceId: idStr.optional(),
});

/** PATCH /admin/devices/:id — przypisanie ESP32 do dowolnego obiektu/strefy bez zmian w kodzie. */
export const UpdateDeviceBody = z
  .object({
    name: z.string().min(2).max(120),
    facilityId: idStr,
    zoneId: idStr,
  })
  .partial();
export type UpdateDeviceInput = z.input<typeof UpdateDeviceBody>;

// ---------- Device API v2 (ESP32) — pola addytywne ----------

export const HeartbeatOutputReport = z.object({
  key: z.string().min(1).max(24),
  gpio: gpio.optional(),
  state: z.enum(["ON", "OFF", "LOCKED", "UNLOCKED", "UNKNOWN"]),
  level: z.union([z.literal(0), z.literal(1)]).nullable().optional(),
  sensorState: z.enum(["ACTIVE", "INACTIVE"]).nullable().optional(),
});

export const AckOutputReport = z.object({
  key: z.string().min(1).max(24),
  state: z.enum(["ON", "OFF", "LOCKED", "UNLOCKED", "UNKNOWN"]),
  level: z.union([z.literal(0), z.literal(1)]).nullable().optional(),
});

export interface DeviceConfigOutput {
  key: string;
  kind: OutputKind;
  gpio: number;
  sensorGpio: number | null;
  enabled: boolean;
  /** LIGHT */
  activeHigh?: boolean;
  /** SERVO_ACCESS */
  closedDeg?: number;
  openDeg?: number;
  pulseMs?: number;
}

export interface DeviceConfigResponse {
  deviceId: string;
  configVersion: string;
  pollIntervalMs: number;
  heartbeatIntervalMs: number;
  outputs: DeviceConfigOutput[];
  serverNow: string;
}

export type DeviceOutputCommandWire =
  | { id: string; type: "SET_OUTPUT"; expiresAt: string; output: string; gpio: number; state: "ON" | "OFF" }
  | {
      id: string;
      type: "PULSE_SERVO";
      expiresAt: string;
      output: string;
      gpio: number;
      durationMs: number;
      openDeg: number;
      closedDeg: number;
    };

// ---------- Wyjścia (DTO operatora) ----------

export interface ControlCommand {
  id: string;
  outputId: string;
  outputKey: string;
  gpio: number;
  action: OutputAction;
  desiredState: string;
  durationMs: number | null;
  source: CommandSource;
  actorId: string | null;
  actorName: string | null;
  automationId: string | null;
  automationName: string | null;
  status: DeviceCommandStatus;
  createdAt: string;
  expiresAt: string;
  deliveredAt: string | null;
  deliveryCount: number;
  ackAt: string | null;
  reason: string | null;
  reportedState: string | null;
  reportedLevel: 0 | 1 | null;
}

export interface ControlOutput {
  id: string;
  key: string;
  kind: OutputKind;
  label: string;
  gpio: number;
  activeHigh: boolean;
  servoClosedDeg: number;
  servoOpenDeg: number;
  pulseMs: number;
  sensorGpio: number | null;
  nominalPowerW: number;
  enabled: boolean;
  /** stan wyjścia GPIO zgłoszony przez ESP32 */
  reportedState: ReportedOutputState | null;
  reportedLevel: 0 | 1 | null;
  reportedAt: string | null;
  /** stan zweryfikowany czujnikiem; null => „niezweryfikowany (brak czujnika)” */
  verifiedState: VerifiedOutputState | null;
  verifiedAt: string | null;
  /** desiredState ostatniego polecenia (ręcznego lub automatyzacji) */
  desiredState: string | null;
  /** polecenie w toku (REQUESTED/DELIVERED), jeśli jest */
  activeCommand: ControlCommand | null;
}

export interface ControlDeviceSummary {
  device: Device;
  facilityName: string;
  zoneName: string;
  lastHeartbeatAt: string | null;
  lastPollAt: string | null;
  firmwareVersion: string | null;
  protocolVersion: number;
  configVersion: string | null;
  expectedConfigVersion: string;
  configError: string | null;
  rssi: number | null;
  ip: string | null;
  uptimeS: number | null;
  outputs: ControlOutput[];
  pendingCount: number;
}

export interface AutomationRunDto {
  id: string;
  automationId: string;
  slotKey: string;
  trigger: AutomationTrigger;
  firedAt: string;
  commandId: string | null;
  result: AutomationRunResult;
  reason: string | null;
  command: ControlCommand | null;
}

export interface AutomationDto {
  id: string;
  outputId: string;
  outputKey: string;
  deviceId: string;
  name: string;
  kind: AutomationKind;
  timeOfDay: string | null;
  onLongerThanMin: number | null;
  /** BOOKING: minuty po końcu rezerwacji */
  offAfterBookingMin: number | null;
  requireNoBooking: boolean;
  /** OFF = tylko wyłącza; ON_OFF = BOOKING (włącza przy check-inie, wyłącza po rezerwacji) */
  action: "OFF" | "ON_OFF";
  baselineOnMin: number;
  enabled: boolean;
  lastRunAt: string | null;
  lastRun: AutomationRunDto | null;
  /** tylko SCHEDULE */
  nextRunAt: string | null;
}

export interface ControlDeviceDetail extends ControlDeviceSummary {
  pendingCommands: ControlCommand[];
  recentCommands: ControlCommand[];
  automations: AutomationDto[];
  offlineAfterMs: number;
  serverNow: string;
}

export interface EnergyEstimateItem {
  outputId: string;
  outputKey: string;
  label: string;
  nominalPowerW: number;
  avoidedHours: number;
  avoidedKwh: number;
  avoidedCostPln: number;
  runsCounted: number;
}

export interface EnergyEstimateResponse {
  kind: "ESTIMATE";
  label: string;
  pricePlnPerKwh: number;
  formula: string;
  from: string;
  to: string;
  items: EnergyEstimateItem[];
  totals: { avoidedKwh: number; avoidedCostPln: number };
  assumptions: string[];
}

export type ControlDevicesResponse = { items: ControlDeviceSummary[]; serverNow: string };
export type ControlCommandResponse = { command: ControlCommand };
export type ControlCommandStatusResponse = { command: ControlCommand; serverNow: string };
export type ControlCommandsResponse = { items: ControlCommand[] };
export type ControlOutputResponse = { output: ControlOutput };
export type AutomationsResponse = { items: AutomationDto[]; serverNow: string };
export type AutomationResponse = { automation: AutomationDto };
export type AutomationRunResponse = { run: AutomationRunDto };
export type AutomationRunsResponse = { items: AutomationRunDto[] };
export type EnergySettingsResponse = { pricePlnPerKwh: number };
export type UpdateDeviceResponse = { device: Device };
