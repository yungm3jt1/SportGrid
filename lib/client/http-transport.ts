import { ApiError } from "./errors";
import type * as T from "./types";
import type { AdminInput, ControlInput } from "./types";

type Query = Record<string, string | number | undefined | null>;

function qs(q?: Query): string {
  if (!q) return "";
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/**
 * Typed client `/api/v1`. Sesja: cookie httpOnly `sg_session` (same-origin).
 * Rola zawsze z sesji serwera — UI nigdy jej nie przesyła.
 * Endpointy urządzeń (commands/next, ack, heartbeat) celowo pominięte:
 * przeglądarka nie rozmawia ze sprzętem i nie zna tokenów urządzeń.
 */
export function createApi(baseUrl = "/api/v1") {
  async function req<R>(
    method: "GET" | "POST" | "PATCH" | "DELETE",
    path: string,
    opts: { query?: Query; body?: unknown; idempotencyKey?: string; signal?: AbortSignal } = {},
  ): Promise<R> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;

    let res: Response;
    try {
      res = await fetch(`${baseUrl}${path}${qs(opts.query)}`, {
        method,
        headers,
        credentials: "same-origin",
        cache: "no-store",
        signal: opts.signal,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      });
    } catch (e) {
      if ((e as Error)?.name === "AbortError") throw e;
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

  return {
    // auth / meta
    meta: () => req<T.MetaResponse>("GET", "/meta"),
    me: () => req<T.MeResponse>("GET", "/me"),
    demoAccounts: () => req<{ items: T.User[] }>("GET", "/auth/demo-accounts"),
    demoLogin: (userId: string) => req<T.DemoLoginResponse>("POST", "/auth/demo-login", { body: { userId } }),
    logout: () => req<{ ok: true }>("POST", "/auth/logout", { body: {} }),

    // katalog
    facilities: (q?: { kind?: T.FacilityKind; schoolId?: string }) => req<T.FacilitiesResponse>("GET", "/facilities", { query: q }),
    schools: () => req<T.SchoolsResponse>("GET", "/schools"),
    groups: () => req<T.GroupsResponse>("GET", "/groups"),
    availability: (q: { facilityId: string; from: string; to: string; partySize?: number }, signal?: AbortSignal) =>
      req<T.AvailabilityResponse>("GET", "/availability", { query: q, signal }),
    /** [v0.5] zdjęcia w efektywnej kolejności; all=true (tylko zarządca) dołącza ukryte */
    facilityPhotos: (id: string, opts: { all?: boolean } = {}, signal?: AbortSignal) =>
      req<T.FacilityPhotosResponse>("GET", `/facilities/${enc(id)}/photos`, { query: { all: opts.all ? "1" : undefined }, signal }),

    // harmonogram
    schedule: (q: { facilityId: string; from: string; to: string }) => req<T.ScheduleResponse>("GET", "/schedule", { query: q }),
    createBlock: (body: { resourceId: string; startAt: string; endAt: string; type: T.BlockType; reason: string }) =>
      req<T.CreateBlockResponse>("POST", "/schedule/blocks", { body }),

    // rezerwacje
    hold: (body: { resourceId: string; startAt: string; endAt: string; partySize: number; groupId?: string }, idempotencyKey: string) =>
      req<T.HoldResponse>("POST", "/bookings/hold", { body, idempotencyKey }),
    pay: (id: string, mockPaymentResult: "SUCCESS" | "FAILURE", idempotencyKey: string) =>
      req<T.PayResponse>("POST", `/bookings/${enc(id)}/pay`, { body: { mockPaymentResult }, idempotencyKey }),
    bookings: (q?: { from?: string; to?: string; facilityId?: string; status?: T.BookingStatus; limit?: number }) =>
      req<T.BookingsResponse>("GET", "/bookings", { query: q }),
    ticket: (id: string) => req<T.TicketResponse>("GET", `/bookings/${enc(id)}/ticket`),
    cancel: (id: string, reason?: string) => req<T.CancelResponse>("POST", `/bookings/${enc(id)}/cancel`, { body: { reason } }),

    // dostęp
    unlock: (body: { bookingId: string; deviceId: string; requestId: string }) => req<T.UnlockResponse>("POST", "/access/unlock", { body }),
    command: (id: string) => req<T.CommandStatusResponse>("GET", `/access/commands/${enc(id)}`),

    // operacje
    devices: (q?: { facilityId?: string }) => req<T.DevicesResponse>("GET", "/devices", { query: q }),
    events: (q?: { facilityId?: string; since?: string; limit?: number; severity?: T.Severity }) =>
      req<T.EventsResponse>("GET", "/events", { query: q }),
    report: (q: { from: string; to: string; facilityId?: string }) => req<T.ReportSummaryResponse>("GET", "/reports/summary", { query: q }),

    // optymalizator
    optimizerRequests: (q?: { status?: T.DemandStatus; from?: string; to?: string; limit?: number }) =>
      req<T.OptimizerRequestsResponse>("GET", "/optimizer/requests", { query: q }),
    recommend: (body: { requests: T.DemandRequest[]; from: string; to: string }) =>
      req<T.RecommendResponse>("POST", "/optimizer/recommend", { body }),
    benchmark: (q?: { from?: string; to?: string }) => req<T.BenchmarkResponse>("GET", "/optimizer/benchmark", { query: q }),

    // [v0.3] konfiguracja obiektów — tylko OPERATOR
    admin: {
      createSchool: (body: AdminInput["school"]) => req<T.School>("POST", "/admin/schools", { body }),
      createFacility: (body: AdminInput["facility"]) => req<T.Facility>("POST", "/admin/facilities", { body }),
      updateFacility: (id: string, body: AdminInput["facilityUpdate"]) => req<T.Facility>("PATCH", `/admin/facilities/${enc(id)}`, { body }),
      addZones: (id: string, zones: AdminInput["zone"][]) => req<T.Facility>("POST", `/admin/facilities/${enc(id)}/zones`, { body: { zones } }),
      createResource: (id: string, body: AdminInput["resource"]) => req<T.Resource>("POST", `/admin/facilities/${enc(id)}/resources`, { body }),
      setOpeningHours: (id: string, body: AdminInput["openingHours"]) => req<T.OpeningHoursResponse>("POST", `/admin/facilities/${enc(id)}/opening-hours`, { body }),
      createDevice: (id: string, body: AdminInput["device"]) => req<T.DeviceProvisionResponse>("POST", `/admin/facilities/${enc(id)}/devices`, { body }),
      rotateDeviceToken: (deviceId: string) => req<T.DeviceProvisionResponse>("POST", `/admin/devices/${enc(deviceId)}/token`, { body: {} }),
      /** [v0.4] przypisanie urządzenia do innego obiektu/strefy lub zmiana nazwy */
      updateDevice: (deviceId: string, body: ControlInput["deviceUpdate"]) =>
        req<T.UpdateDeviceResponse>("PATCH", `/admin/devices/${enc(deviceId)}`, { body }),
      // [v0.5] zdjęcia — OPERATOR lub SCHOOL-właściciel obiektu (wgrywanie: lib/client/photos.ts, bo XHR z postępem)
      updatePhoto: (facilityId: string, photoId: string, body: AdminInput["photoUpdate"]) =>
        req<T.FacilityPhoto>("PATCH", `/facilities/${enc(facilityId)}/photos/${enc(photoId)}`, { body }),
      deletePhoto: (facilityId: string, photoId: string) =>
        req<T.DeletePhotoResponse>("DELETE", `/facilities/${enc(facilityId)}/photos/${enc(photoId)}`),
      reorderPhotos: (facilityId: string, ids: string[]) =>
        req<T.ReorderPhotosResponse>("POST", `/facilities/${enc(facilityId)}/photos/order`, { body: { ids } }),
      revertPhotos: (facilityId: string) =>
        req<T.RevertPhotosResponse>("POST", `/facilities/${enc(facilityId)}/photos/revert`, { body: { confirm: true } }),
    },

    // [v0.4] SPORTGRID CONTROL — tylko OPERATOR. Sukces fizyczny wyłącznie przy status "ACKED" z serwera.
    control: {
      listDevices: (q?: { facilityId?: string }) => req<T.ControlDevicesResponse>("GET", "/control/devices", { query: q }),
      getDevice: (deviceId: string) => req<T.ControlDeviceDetail>("GET", `/control/devices/${enc(deviceId)}`),
      createOutput: (deviceId: string, body: ControlInput["output"]) =>
        req<T.ControlOutputResponse>("POST", `/control/devices/${enc(deviceId)}/outputs`, { body }),
      updateOutput: (outputId: string, body: ControlInput["outputPatch"]) =>
        req<T.ControlOutputResponse>("PATCH", `/control/outputs/${enc(outputId)}`, { body }),
      /** requestId: jeden na kliknięcie (newRequestId), ponowiony przy retry tego samego kliknięcia */
      sendCommand: (outputId: string, body: ControlInput["command"] & { requestId: string }) =>
        req<T.ControlCommandResponse>("POST", `/control/outputs/${enc(outputId)}/commands`, { body, idempotencyKey: body.requestId }),
      getCommand: (commandId: string) => req<T.ControlCommandStatusResponse>("GET", `/control/commands/${enc(commandId)}`),
      listCommands: (deviceId: string, q?: { limit?: number; status?: T.DeviceCommandStatus }) =>
        req<T.ControlCommandsResponse>("GET", `/control/devices/${enc(deviceId)}/commands`, { query: q }),
      listAutomations: (q?: { deviceId?: string }) => req<T.AutomationsResponse>("GET", "/control/automations", { query: q }),
      createAutomation: (body: ControlInput["automation"]) => req<T.AutomationResponse>("POST", "/control/automations", { body }),
      updateAutomation: (id: string, body: ControlInput["automationPatch"]) =>
        req<T.AutomationResponse>("PATCH", `/control/automations/${enc(id)}`, { body }),
      runAutomation: (id: string, requestId: string) =>
        req<T.AutomationRunResponse>("POST", `/control/automations/${enc(id)}/run`, { body: { requestId } }),
      listRuns: (id: string, q?: { limit?: number }) => req<T.AutomationRunsResponse>("GET", `/control/automations/${enc(id)}/runs`, { query: q }),
      energy: (q?: { deviceId?: string; from?: string; to?: string }) => req<T.EnergyEstimateResponse>("GET", "/control/energy", { query: q }),
      updateEnergySettings: (body: { pricePlnPerKwh: number; deviceId?: string }) =>
        req<T.EnergySettingsResponse>("PATCH", "/control/energy-settings", { body }),
    },
  };
}

export type SportGridApi = ReturnType<typeof createApi>;
