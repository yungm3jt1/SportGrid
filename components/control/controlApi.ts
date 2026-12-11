/**
 * Klient operatorskiego API CONTROL (ESP32) — zgodny z kontraktem PLAN.md §4.
 *
 * Dlaczego osobny moduł: backend dodaje `api.control.*` równolegle; UI potrzebuje stabilnego,
 * typowanego punktu wejścia niezależnie od kolejności scalania. Transport jest ten sam co
 * w `lib/client` (cookie sesji, format błędów `{error:{code,message,details}}` → `ApiError`).
 * Endpointy urządzenia (heartbeat/next/ack) celowo NIE są tu dostępne — przeglądarka nie zna tokenów.
 */
import { ApiError } from "@/lib/client/errors";
import type { Device } from "@/lib/client";

// ── Typy kontraktu: jedno źródło prawdy w lib/contracts/control.ts (import tylko typów — bez Zod w bundlu) ──

import type {
  AutomationDto,
  AutomationRunDto,
  AutomationRunResult,
  ControlCommand,
  ControlCommandInput,
  ControlDeviceDetail,
  ControlDeviceSummary,
  ControlOutput,
  CreateAutomationInput,
  DeviceCommandStatus,
  EnergyEstimateResponse,
  OutputInput,
  OutputKind,
  OutputPatch,
  UpdateAutomationInput,
} from "@/lib/contracts/control";

export type { AutomationDto, AutomationRunDto, ControlCommand, ControlDeviceDetail, ControlDeviceSummary, ControlOutput, OutputInput, OutputKind };
export type CommandStatus = DeviceCommandStatus;
export type RunResult = AutomationRunResult;
export type EnergyEstimate = EnergyEstimateResponse;
/** W UI requestId jest zawsze obowiązkowy (jeden na kliknięcie), choć kontrakt dopuszcza sam nagłówek. */
export type SendCommandBody = ControlCommandInput & { requestId: string };

export interface RegisterDeviceBody {
  id?: string;
  zoneId: string;
  name: string;
  kind: "LIGHT";
  adapter: "HTTP_POLL";
  capabilities: ["LIGHT"];
  outputs?: OutputInput[];
  preset?: "ESP32_LED_SERVO";
}

// ── Transport ────────────────────────────────────────────────────────────────

type Query = Record<string, string | number | undefined | null>;

async function req<R>(method: "GET" | "POST" | "PATCH", path: string, opts: { query?: Query; body?: unknown; idempotencyKey?: string; signal?: AbortSignal } = {}): Promise<R> {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const q = p.toString();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}${q ? `?${q}` : ""}`, {
      method,
      headers,
      credentials: "same-origin",
      cache: "no-store",
      signal: opts.signal,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    // status 0 = brak połączenia; UI pozwala ponowić z TYM SAMYM requestId (idempotencja serwera)
    throw new ApiError(0, "NETWORK", "");
  }
  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  if (!res.ok) {
    const e = (json as { error?: { code?: string; message?: string; details?: Record<string, unknown> } })?.error;
    throw new ApiError(res.status, e?.code ?? `HTTP_${res.status}`, e?.message ?? "", e?.details);
  }
  return json as R;
}

const enc = encodeURIComponent;

export const controlApi = {
  listDevices: (q?: { facilityId?: string }, signal?: AbortSignal) =>
    req<{ items: ControlDeviceSummary[]; serverNow: string }>("GET", "/control/devices", { query: q, signal }),
  getDevice: (id: string, signal?: AbortSignal) => req<ControlDeviceDetail>("GET", `/control/devices/${enc(id)}`, { signal }),
  createOutput: (deviceId: string, body: OutputInput) => req<{ output: ControlOutput }>("POST", `/control/devices/${enc(deviceId)}/outputs`, { body }),
  updateOutput: (outputId: string, body: OutputPatch) => req<{ output: ControlOutput }>("PATCH", `/control/outputs/${enc(outputId)}`, { body }),
  // requestId w body + nagłówek Idempotency-Key (alias) — oba równe, więc serwer ich nie odrzuci
  sendCommand: (outputId: string, body: SendCommandBody) =>
    req<{ command: ControlCommand }>("POST", `/control/outputs/${enc(outputId)}/commands`, { body, idempotencyKey: body.requestId }),
  getCommand: (commandId: string, signal?: AbortSignal) => req<{ command: ControlCommand; serverNow: string }>("GET", `/control/commands/${enc(commandId)}`, { signal }),
  listCommands: (deviceId: string, q?: { limit?: number; status?: CommandStatus }, signal?: AbortSignal) =>
    req<{ items: ControlCommand[] }>("GET", `/control/devices/${enc(deviceId)}/commands`, { query: q, signal }),
  listAutomations: (deviceId: string, signal?: AbortSignal) => req<{ items: AutomationDto[]; serverNow: string }>("GET", "/control/automations", { query: { deviceId }, signal }),
  createAutomation: (body: CreateAutomationInput) => req<{ automation: AutomationDto }>("POST", "/control/automations", { body }),
  updateAutomation: (id: string, body: UpdateAutomationInput) => req<{ automation: AutomationDto }>("PATCH", `/control/automations/${enc(id)}`, { body }),
  runAutomation: (id: string, requestId: string) => req<{ run: AutomationRunDto }>("POST", `/control/automations/${enc(id)}/run`, { body: { requestId } }),
  listRuns: (id: string, limit = 50, signal?: AbortSignal) => req<{ items: AutomationRunDto[] }>("GET", `/control/automations/${enc(id)}/runs`, { query: { limit }, signal }),
  energy: (q: { deviceId?: string; from?: string; to?: string }, signal?: AbortSignal) => req<EnergyEstimate>("GET", "/control/energy", { query: q, signal }),
  // deviceId tylko jako kontekst zdarzenia ENERGY_SETTINGS_CHANGED (Event wymaga obiektu)
  updateEnergySettings: (pricePlnPerKwh: number, deviceId?: string) => req<{ pricePlnPerKwh: number }>("PATCH", "/control/energy-settings", { body: { pricePlnPerKwh, deviceId } }),
  // admin (rejestracja / przeniesienie / rotacja tokenu)
  registerDevice: (facilityId: string, body: RegisterDeviceBody) =>
    req<{ device: Device & { outputs?: ControlOutput[] }; deviceToken?: string }>("POST", `/admin/facilities/${enc(facilityId)}/devices`, { body }),
  updateDevice: (id: string, body: { name?: string; facilityId?: string; zoneId?: string }) => req<{ device: Device }>("PATCH", `/admin/devices/${enc(id)}`, { body }),
  rotateToken: (id: string) => req<{ device: Device; deviceToken?: string }>("POST", `/admin/devices/${enc(id)}/token`, { body: {} }),
};

export const TERMINAL: ReadonlySet<CommandStatus> = new Set(["ACKED", "FAILED", "EXPIRED"]);
export const isTerminal = (s: CommandStatus) => TERMINAL.has(s);
