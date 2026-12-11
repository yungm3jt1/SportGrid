/**
 * [v0.4] SPORTGRID CONTROL — wyjścia ESP32 (LED = oświetlenie, serwo SG90 = zamek), polecenia i ich cykl życia.
 *
 * Zasady (dlaczego tak):
 *  - Polecenie jest TRWAŁE (DeviceCommand) i kończy się wyłącznie ACK urządzenia (ACKED/FAILED) albo TTL (EXPIRED).
 *    Serwer nigdy nie „udaje” ACK dla HTTP_POLL — brak fałszywego sukcesu fizycznego.
 *  - Jedno polecenie w toku na wyjście (blokada wiersza DeviceOutput) — brak wyścigu Włącz/Wyłącz.
 *  - Idempotencja: requestId @unique; ponowienie tego samego kliknięcia zwraca to samo polecenie.
 *  - reportedState = stan GPIO ZGŁOSZONY przez ESP32; verifiedState wyłącznie z czujnika (sensorGpio).
 *  - Stare urządzenia/symulator (bez ?v=2) nie dostają nowych typów poleceń — zgodność wsteczna.
 */
import { Prisma } from "@prisma/client";
import type { Device, DeviceCommand, DeviceOutput, User } from "@prisma/client";
import type * as Ctl from "@/lib/contracts/control";
import { ENERGY_ESTIMATE_LABEL, ESP32_PRESET, INPUT_ONLY_GPIOS, MAX_OUTPUTS_PER_DEVICE, NON_TERMINAL_COMMAND_STATUSES, RESERVED_GPIOS } from "@/lib/contracts/control";
import type { NextCommandResponse } from "@/lib/contracts/api";
import { prisma, type Tx } from "../db";
import { config } from "../config";
import { AppError, err } from "../errors";
import { sha256Hex } from "../crypto";
import { isDeviceOnline, toDevice } from "../mappers";
import { rateLimit } from "../auth";
import { logEvent } from "./events";
import { ackCommand, nextCommand, touch } from "./access";

type Db = Tx | typeof prisma;
const NT = [...NON_TERMINAL_COMMAND_STATUSES] as ("REQUESTED" | "DELIVERED")[];
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const lvl = (n: number | null | undefined): 0 | 1 | null => (n === 0 || n === 1 ? n : null);

/** Interwały podawane urządzeniu w /config — firmware i tak ma własne domyślne. */
const POLL_INTERVAL_MS = 1_000;
const HEARTBEAT_INTERVAL_MS = 5_000;

/** Preset rejestracji ESP32: LED GPIO 4 (moc nominalna oświetlenia hali do SZACUNKU) + serwo SG90 GPIO 18. */
export const PRESET_OUTPUTS: Ctl.OutputInput[] = [
  { key: "led", kind: "LIGHT", label: "Oświetlenie obiektu (LED)", gpio: 4, nominalPowerW: 400 },
  { key: "servo", kind: "SERVO_ACCESS", label: "Zamek elektroniczny (serwo SG90)", gpio: 18, servoClosedDeg: 0, servoOpenDeg: 90, pulseMs: 3000 },
];

// ---------------- Walidacja konfiguracji GPIO ----------------

type GpioShape = { key: string; gpio: number; sensorGpio?: number | null };

/**
 * GPIO unikalne w obrębie urządzenia; czujnik nie może być jednocześnie wyjściem.
 * Piny flash 6–11 odrzucamy zawsze (ich użycie zawiesza klasyczne ESP32); resztę zawęża allowlista w firmware.
 */
export function validateOutputSet(outputs: GpioShape[]): void {
  for (const o of outputs) {
    for (const pin of [o.gpio, o.sensorGpio]) {
      if (pin != null && (RESERVED_GPIOS as readonly number[]).includes(pin)) {
        throw err.validation(`GPIO ${pin} jest zarezerwowany (pamięć flash ESP32)`, { reason: "GPIO_RESERVED", gpio: pin, key: o.key });
      }
      // 34–39: tylko wejście, bez pull-upu — firmware i tak by odrzucił konfigurację (GPIO_NOT_ALLOWED)
      if (pin != null && (INPUT_ONLY_GPIOS as readonly number[]).includes(pin)) {
        throw err.validation(`GPIO ${pin} na ESP32 jest tylko wejściem (34–39, bez pull-upu) — nie może sterować wyjściem ani obsłużyć czujnika`, {
          reason: "GPIO_INPUT_ONLY",
          gpio: pin,
          key: o.key,
        });
      }
    }
  }
  const keys = new Set<string>();
  for (const o of outputs) {
    if (keys.has(o.key)) throw new AppError("INVALID_STATE", `Wyjście o kluczu „${o.key}” już istnieje`, { reason: "KEY_TAKEN", key: o.key });
    keys.add(o.key);
  }
  const used = new Map<number, string>();
  for (const o of outputs) {
    const pins = [o.gpio, ...(o.sensorGpio != null ? [o.sensorGpio] : [])];
    for (const pin of pins) {
      const owner = used.get(pin);
      if (owner !== undefined) {
        throw new AppError("INVALID_STATE", `GPIO ${pin} jest już użyty (${owner})`, { reason: "GPIO_CONFLICT", gpio: pin, key: o.key });
      }
      used.set(pin, o.key);
    }
  }
}

/** Dane do zapisu wyjścia z wartościami domyślnymi zgodnymi ze schematem. */
export function outputCreateData(input: Ctl.OutputInput) {
  return {
    key: input.key,
    kind: input.kind,
    label: input.label,
    gpio: input.gpio,
    activeHigh: input.activeHigh ?? true,
    servoClosedDeg: input.servoClosedDeg ?? 0,
    servoOpenDeg: input.servoOpenDeg ?? 90,
    pulseMs: input.pulseMs ?? 3000,
    sensorGpio: input.sensorGpio ?? null,
    nominalPowerW: input.nominalPowerW ?? 0,
    enabled: input.enabled ?? true,
  };
}

/** Wyjścia do utworzenia przy rejestracji: jawna lista > preset > brak. */
export function outputsForRegistration(input: { outputs?: Ctl.OutputInput[]; preset?: typeof ESP32_PRESET }): Ctl.OutputInput[] {
  if (input.outputs?.length) return input.outputs;
  if (input.preset === ESP32_PRESET) return PRESET_OUTPUTS;
  return [];
}

// ---------------- Konfiguracja dla urządzenia ----------------

export function deviceConfigOutputs(outputs: DeviceOutput[]): Ctl.DeviceConfigOutput[] {
  return outputs
    .filter((o) => o.enabled)
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((o) =>
      o.kind === "LIGHT"
        ? { key: o.key, kind: o.kind, gpio: o.gpio, activeHigh: o.activeHigh, sensorGpio: o.sensorGpio, enabled: true }
        : { key: o.key, kind: o.kind, gpio: o.gpio, closedDeg: o.servoClosedDeg, openDeg: o.servoOpenDeg, pulseMs: o.pulseMs, sensorGpio: o.sensorGpio, enabled: true },
    );
}

/** Krótki odcisk konfiguracji — ESP32 porównuje go z zastosowaną wersją i pobiera /config przy różnicy. */
export function configVersion(outputs: DeviceOutput[]): string {
  return `c-${sha256Hex(JSON.stringify(deviceConfigOutputs(outputs))).slice(0, 6)}`;
}

async function upsertRuntime(db: Db, deviceId: string, data: Prisma.DeviceRuntimeUncheckedUpdateInput) {
  await db.deviceRuntime.upsert({
    where: { deviceId },
    create: { deviceId, ...(data as Omit<Prisma.DeviceRuntimeUncheckedCreateInput, "deviceId">) },
    update: data,
  });
}

/** GET /devices/:id/config — także liczy się jako kontakt urządzenia. */
export async function deviceConfig(device: Device, at: Date): Promise<Ctl.DeviceConfigResponse> {
  await touch(device, at);
  await upsertRuntime(prisma, device.id, { offlineLoggedAt: null });
  const outputs = await prisma.deviceOutput.findMany({ where: { deviceId: device.id } });
  return {
    deviceId: device.id,
    configVersion: configVersion(outputs),
    pollIntervalMs: POLL_INTERVAL_MS,
    heartbeatIntervalMs: HEARTBEAT_INTERVAL_MS,
    outputs: deviceConfigOutputs(outputs),
    serverNow: at.toISOString(),
  };
}

// ---------------- Stan zgłoszony przez urządzenie ----------------

/** Zapis stanu zgłoszonego; zdarzenie tylko przy zmianie (nie zaśmiecamy dziennika co 5 s). */
async function recordReportedState(
  db: Db,
  device: Device,
  output: DeviceOutput,
  rep: { state: string; level?: number | null; sensorState?: "ACTIVE" | "INACTIVE" | null },
  at: Date,
  source: "HEARTBEAT" | "ACK",
) {
  const hasSensor = output.sensorGpio != null;
  await db.deviceOutput.update({
    where: { id: output.id },
    data: {
      reportedState: rep.state,
      reportedLevel: lvl(rep.level),
      reportedAt: at,
      // weryfikacja wyłącznie z czujnika — bez czujnika zostaje null („niezweryfikowany”)
      ...(hasSensor && rep.sensorState !== undefined ? { verifiedState: rep.sensorState ?? null, verifiedAt: at } : {}),
    },
  });
  if (output.reportedState !== rep.state) {
    await logEvent(db, {
      facilityId: device.facilityId,
      type: "OUTPUT_STATE_CHANGED",
      timestamp: at,
      deviceId: device.id,
      message: `ESP32 zgłasza wyjście „${output.label}” (GPIO ${output.gpio}): ${output.reportedState ?? "brak danych"} → ${rep.state} (stan zgłoszony, nie pomiar)`,
      metadata: { outputId: output.id, outputKey: output.key, gpio: output.gpio, from: output.reportedState, to: rep.state, level: lvl(rep.level), source },
    });
  }
}

/**
 * Rozszerzenie heartbeat (v2): telemetria łącza + stany wyjść. Stare ciało bez nowych pól działa jak dawniej
 * (dla urządzeń bez wyjść nic się nie zmienia, odpowiedź bez configVersion).
 */
export async function applyHeartbeatOutputs(
  device: Device,
  body: {
    protocolVersion?: number;
    configVersion?: string | null;
    configError?: string | null;
    uptimeS?: number;
    rssi?: number;
    ip?: string;
    freeHeap?: number;
    outputs?: { key: string; gpio?: number; state: string; level?: number | null; sensorState?: "ACTIVE" | "INACTIVE" | null }[];
  },
  at: Date,
): Promise<{ configVersion?: string }> {
  const outputs = await prisma.deviceOutput.findMany({ where: { deviceId: device.id } });
  const isV2 = body.protocolVersion !== undefined || body.outputs !== undefined || body.configVersion !== undefined;
  if (!outputs.length && !isV2) return {};
  await upsertRuntime(prisma, device.id, {
    lastHeartbeatAt: at,
    offlineLoggedAt: null,
    ...(body.protocolVersion !== undefined ? { protocolVersion: body.protocolVersion } : {}),
    ...(body.configVersion !== undefined ? { configVersion: body.configVersion } : {}),
    ...(body.configError !== undefined ? { configError: body.configError } : {}),
    ...(body.uptimeS !== undefined ? { uptimeS: body.uptimeS } : {}),
    ...(body.rssi !== undefined ? { rssi: body.rssi } : {}),
    ...(body.ip !== undefined ? { ip: body.ip } : {}),
    ...(body.freeHeap !== undefined ? { freeHeap: body.freeHeap } : {}),
  });
  for (const rep of body.outputs ?? []) {
    const o = outputs.find((x) => x.key === rep.key);
    if (!o) continue; // nieznany klucz — ignorujemy (stara konfiguracja w urządzeniu)
    // urządzenie jeszcze na starym pinie — to stan innego GPIO, nie zapisujemy go jako stanu tego wyjścia
    if (rep.gpio !== undefined && rep.gpio !== o.gpio) continue;
    await recordReportedState(prisma, device, o, rep, at, "HEARTBEAT");
  }
  return { configVersion: configVersion(outputs) };
}

// ---------------- Polecenia: tworzenie ----------------

function wrongState(message: string, reason: string, extra: Record<string, unknown> = {}) {
  return new AppError("INVALID_STATE", message, { reason, ...extra });
}

/**
 * Wspólne wstawienie polecenia (ręczne i automatyzacja) + zdarzenie audytowe w tej samej transakcji.
 * TTL = termin na ACK: serwo krótko (dostęp), światło dłużej (może czekać na powrót łącza).
 */
export async function insertCommand(
  tx: Tx,
  args: {
    device: Device;
    output: DeviceOutput;
    action: Ctl.OutputAction;
    desiredState: string;
    durationMs: number | null;
    requestId: string;
    source: Ctl.CommandSource;
    actorId: string | null;
    automationId: string | null;
    automationName?: string | null;
    at: Date;
  },
): Promise<DeviceCommand> {
  const ttl = args.action === "PULSE_SERVO" ? config.servoCommandTtlMs : config.outputCommandTtlMs;
  const c = await tx.deviceCommand.create({
    data: {
      deviceId: args.device.id,
      outputId: args.output.id,
      outputKey: args.output.key,
      gpio: args.output.gpio,
      action: args.action,
      desiredState: args.desiredState,
      durationMs: args.durationMs,
      requestId: args.requestId,
      source: args.source,
      actorId: args.actorId,
      automationId: args.automationId,
      status: "REQUESTED",
      createdAt: args.at,
      expiresAt: new Date(args.at.getTime() + ttl),
    },
  });
  const servo = args.action === "PULSE_SERVO";
  await logEvent(tx, {
    facilityId: args.device.facilityId,
    type: "OUTPUT_COMMAND_REQUESTED",
    severity: servo ? "WARNING" : "INFO",
    timestamp: args.at,
    actorId: args.actorId,
    deviceId: args.device.id,
    message: servo
      ? `Polecenie impulsu serwa zamka (GPIO ${args.output.gpio}, ${args.durationMs ?? args.output.pulseMs} ms) — ${args.source === "MANUAL" ? "operator CONTROL" : `automatyzacja „${args.automationName ?? ""}”`}`
      : `Polecenie ${args.desiredState === "ON" ? "włączenia" : "wyłączenia"} wyjścia „${args.output.label}” (GPIO ${args.output.gpio}) — ${args.source === "MANUAL" ? "ręcznie" : `automatyzacja „${args.automationName ?? ""}”`}; czeka na ACK ESP32`,
    metadata: {
      commandId: c.id,
      outputKey: args.output.key,
      gpio: args.output.gpio,
      action: args.action,
      desiredState: args.desiredState,
      source: args.source,
      ...(args.automationId ? { automationId: args.automationId } : {}),
      ttlMs: ttl,
    },
  });
  return c;
}

async function lockOutput(tx: Tx, outputId: string) {
  await tx.$queryRaw`SELECT id FROM "DeviceOutput" WHERE id = ${outputId} FOR UPDATE`;
}

export async function activeCommandFor(db: Db, outputId: string) {
  return db.deviceCommand.findFirst({ where: { outputId, status: { in: NT } }, orderBy: { createdAt: "desc" } });
}

function sameCommand(c: DeviceCommand, outputId: string, action: string, desiredState: string, actorId: string) {
  return c.outputId === outputId && c.action === action && c.desiredState === desiredState && c.actorId === actorId;
}

/** POST /control/outputs/:id/commands — 202 nowe, 200 powtórka idempotentna. */
export async function createOutputCommand(
  user: User,
  outputId: string,
  body: Ctl.ControlCommandInput,
  idempotencyKey: string | null,
  at: Date,
): Promise<{ status: 200 | 202; command: Ctl.ControlCommand }> {
  if (body.requestId && idempotencyKey && body.requestId !== idempotencyKey) {
    throw err.validation("requestId i nagłówek Idempotency-Key są różne");
  }
  const requestId = body.requestId ?? idempotencyKey;
  if (!requestId || requestId.length < 8 || requestId.length > 100) {
    throw err.validation("Wymagany requestId (8–100 znaków) lub nagłówek Idempotency-Key");
  }
  const desiredState = body.action === "SET_OUTPUT" ? body.state : "UNLOCKED";

  const replay = async () => {
    const existing = await prisma.deviceCommand.findUnique({ where: { requestId } });
    if (!existing) return null;
    if (!sameCommand(existing, outputId, body.action, desiredState, user.id)) {
      throw new AppError("IDEMPOTENCY_MISMATCH", "requestId użyty dla innego polecenia");
    }
    return { status: 200 as const, command: (await toControlCommands([existing]))[0] };
  };
  const again = await replay();
  if (again) return again;

  // limit po sprawdzeniu powtórki — ponowienia tego samego kliknięcia nie zjadają limitu
  rateLimit(`control:${user.id}`, 20, 60_000);

  const output = await prisma.deviceOutput.findUnique({ where: { id: outputId }, include: { device: true } });
  if (!output) throw err.notFound("Wyjście");
  const device = output.device;
  if (device.adapter !== "HTTP_POLL") throw err.validation("Sterowanie wyjściami tylko dla urządzeń HTTP_POLL (ESP32)", { reason: "NOT_HTTP_POLL" });
  if (!output.enabled) throw err.validation("Wyjście jest wyłączone w konfiguracji", { reason: "OUTPUT_DISABLED" });
  const okKind = (body.action === "SET_OUTPUT" && output.kind === "LIGHT") || (body.action === "PULSE_SERVO" && output.kind === "SERVO_ACCESS");
  if (!okKind) throw err.validation(`Polecenie ${body.action} nie pasuje do wyjścia ${output.kind}`, { reason: "WRONG_ACTION_FOR_KIND" });

  await expireDeviceCommands(at, device.id);

  if (body.action === "PULSE_SERVO" && !isDeviceOnline(device, at)) {
    // zamek: nie kolejkujemy impulsu do urządzenia bez łącza (spójnie z /access/unlock)
    await logEvent(prisma, {
      facilityId: device.facilityId,
      type: "DEVICE_OFFLINE_ACCESS_ATTEMPT",
      severity: "CRITICAL",
      timestamp: at,
      actorId: user.id,
      deviceId: device.id,
      message: "Próba aktywacji serwa zamka przy ESP32 offline — polecenie odrzucone",
      metadata: { outputId, lastSeenAt: iso(device.lastSeenAt) },
    });
    throw new AppError("DEVICE_OFFLINE", "ESP32 jest offline — impuls serwa nie zostanie wysłany", { deviceId: device.id });
  }

  let created: DeviceCommand;
  try {
    created = await prisma.$transaction(
      async (tx) => {
        await lockOutput(tx, output.id);
        const active = await activeCommandFor(tx, output.id);
        if (active) {
          throw wrongState("Poprzednie polecenie dla tego wyjścia czeka na potwierdzenie ESP32", "COMMAND_IN_PROGRESS", { commandId: active.id });
        }
        return insertCommand(tx, {
          device,
          output,
          action: body.action,
          desiredState,
          durationMs: body.action === "PULSE_SERVO" ? (body.durationMs ?? output.pulseMs) : null,
          requestId,
          source: "MANUAL",
          actorId: user.id,
          automationId: null,
          at,
        });
      },
      { timeout: 15_000, maxWait: 10_000 },
    );
  } catch (e) {
    // wyścig dwóch identycznych żądań — zwycięzca jest już zapisany
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const r = await replay();
      if (r) return r;
    }
    throw e;
  }
  return { status: 202, command: (await toControlCommands([created]))[0] };
}

// ---------------- Wygaszanie (TTL) ----------------

/** Polecenia bez ACK po terminie → EXPIRED (+ zdarzenie + wynik automatyzacji). Strażnik statusu = brak podwójnego zapisu. */
export async function expireDeviceCommands(at: Date, deviceId?: string): Promise<number> {
  const stale = await prisma.deviceCommand.findMany({
    where: { status: { in: NT }, expiresAt: { lte: at }, ...(deviceId ? { deviceId } : {}) },
    include: { device: true },
  });
  let n = 0;
  for (const c of stale) {
    const reason = c.deliveredAt ? "NO_ACK_BEFORE_TTL" : "NOT_DELIVERED_BEFORE_TTL";
    const r = await prisma.deviceCommand.updateMany({ where: { id: c.id, status: { in: NT } }, data: { status: "EXPIRED", reason } });
    if (!r.count) continue; // ACK wygrał wyścig
    n++;
    await logEvent(prisma, {
      facilityId: c.device.facilityId,
      type: "OUTPUT_COMMAND_EXPIRED",
      severity: "WARNING",
      timestamp: at,
      actorId: c.actorId,
      deviceId: c.deviceId,
      message: `Polecenie dla GPIO ${c.gpio} (${c.outputKey}) wygasło bez potwierdzenia ESP32 — nie traktujemy go jako wykonanego`,
      metadata: { commandId: c.id, outputKey: c.outputKey, gpio: c.gpio, reason, delivered: Boolean(c.deliveredAt) },
    });
    await prisma.automationRun.updateMany({ where: { commandId: c.id, result: "PENDING" }, data: { result: "EXPIRED", reason } });
  }
  return n;
}

// ---------------- Device API: polling v2 i ACK ----------------

/** Kontakt przy pollingu ?v=2 — przed tickiem, żeby detekcja offline nie złapała właśnie odzywającego się urządzenia. */
export async function markPolled(device: Device, at: Date): Promise<Device> {
  await touch(device, at);
  await upsertRuntime(prisma, device.id, { lastPollAt: at, offlineLoggedAt: null, protocolVersion: 2 });
  return { ...device, lastSeenAt: at };
}

function toWire(c: DeviceCommand, o: DeviceOutput): Ctl.DeviceOutputCommandWire {
  if (c.action === "PULSE_SERVO") {
    return {
      id: c.id,
      type: "PULSE_SERVO",
      expiresAt: c.expiresAt.toISOString(),
      output: c.outputKey,
      gpio: c.gpio,
      durationMs: Math.min(c.durationMs ?? o.pulseMs, 10_000),
      openDeg: o.servoOpenDeg,
      closedDeg: o.servoClosedDeg,
    };
  }
  return { id: c.id, type: "SET_OUTPUT", expiresAt: c.expiresAt.toISOString(), output: c.outputKey, gpio: c.gpio, state: c.desiredState as "ON" | "OFF" };
}

/**
 * GET /commands/next?v=2: najpierw UNLOCK (stara ścieżka, bez zmian), potem najstarsze polecenie wyjścia.
 * To samo polecenie jest dostarczane ponownie aż do ACK (urządzenie deduplikuje po id).
 */
export async function nextDeviceCommand(device: Device, at: Date): Promise<NextCommandResponse> {
  const outputs = await prisma.deviceOutput.findMany({ where: { deviceId: device.id } });
  const cv = configVersion(outputs);
  const legacy = await nextCommand(device, at);
  if (legacy.command) return { ...legacy, configVersion: cv };
  for (;;) {
    const c = await prisma.deviceCommand.findFirst({
      where: { deviceId: device.id, status: { in: NT }, expiresAt: { gt: at } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: { output: true },
    });
    if (!c) return { command: null, serverNow: at.toISOString(), configVersion: cv };
    const r = await prisma.deviceCommand.updateMany({
      where: { id: c.id, status: { in: NT } },
      data: { status: "DELIVERED", deliveredAt: c.deliveredAt ?? at, deliveryCount: { increment: 1 } },
    });
    if (!r.count) continue; // równoległy ACK/wygaszenie — weź następne
    return { command: toWire(c, c.output), serverNow: at.toISOString(), configVersion: cv };
  }
}

type AckInput = {
  result: "SUCCESS" | "FAILURE";
  reason?: string;
  doorState?: "OPEN" | "CLOSED" | "UNKNOWN";
  output?: { key: string; state: string; level?: number | null };
};

/** Wspólna ścieżka ACK: najpierw AccessCommand (UNLOCK, logika bez zmian), potem DeviceCommand. */
export async function ackAny(device: Device, commandId: string, input: AckInput, at: Date): Promise<{ status: "ACKED" | "FAILED" }> {
  const access = await prisma.accessCommand.findUnique({ where: { id: commandId }, select: { id: true } });
  if (access) return ackCommand(device, commandId, { result: input.result, doorState: input.doorState, reason: input.reason }, at);
  await touch(device, at);
  await upsertRuntime(prisma, device.id, { offlineLoggedAt: null });
  return ackDeviceCommand(device, commandId, input, at);
}

export async function ackDeviceCommand(device: Device, commandId: string, input: AckInput, at: Date): Promise<{ status: "ACKED" | "FAILED" }> {
  const result = await prisma.$transaction(
    async (tx): Promise<{ status: "ACKED" | "FAILED" } | "EXPIRED"> => {
      await tx.$queryRaw`SELECT id FROM "DeviceCommand" WHERE id = ${commandId} FOR UPDATE`;
      const c = await tx.deviceCommand.findUnique({ where: { id: commandId }, include: { output: true } });
      if (!c || c.deviceId !== device.id) throw err.notFound("Polecenie");
      // duplikat ACK (np. retry po utracie odpowiedzi): zapisany wynik, bez nowego zdarzenia
      if (c.status === "ACKED" || c.status === "FAILED") return { status: c.status };
      const rep = input.output && input.output.key === c.outputKey ? input.output : undefined;
      if (c.status === "EXPIRED") {
        // ACK po wygaśnięciu: polecenie zostaje EXPIRED, ale zgłoszony stan pinu jest prawdziwą informacją z płytki
        if (rep) await recordReportedState(tx, device, c.output, rep, at, "ACK");
        return "EXPIRED";
      }
      if (c.expiresAt <= at) {
        if (rep) await recordReportedState(tx, device, c.output, rep, at, "ACK");
        await tx.deviceCommand.update({ where: { id: c.id }, data: { status: "EXPIRED", reason: "ACK_AFTER_TTL" } });
        await logEvent(tx, {
          facilityId: device.facilityId,
          type: "OUTPUT_COMMAND_EXPIRED",
          severity: "WARNING",
          timestamp: at,
          actorId: c.actorId,
          deviceId: device.id,
          message: `ESP32 potwierdził polecenie dla GPIO ${c.gpio} po terminie — oznaczone jako wygasłe`,
          metadata: { commandId: c.id, outputKey: c.outputKey, gpio: c.gpio, reason: "ACK_AFTER_TTL", lateResult: input.result },
        });
        await tx.automationRun.updateMany({ where: { commandId: c.id, result: "PENDING" }, data: { result: "EXPIRED", reason: "ACK_AFTER_TTL" } });
        return "EXPIRED"; // zapis musi się zatwierdzić — błąd 410 po commit
      }
      // SUCCESS, ale zgłoszony stan pinu ≠ żądany (SET_OUTPUT) => to nie jest sukces fizyczny, zapisujemy FAILED
      const mismatch = input.result === "SUCCESS" && c.action === "SET_OUTPUT" && rep !== undefined && rep.state !== c.desiredState;
      const status = input.result === "SUCCESS" && !mismatch ? ("ACKED" as const) : ("FAILED" as const);
      const reason = status === "FAILED" ? (mismatch ? "READBACK_MISMATCH" : (input.reason?.toUpperCase() ?? "DEVICE_FAILURE")) : null;
      await tx.deviceCommand.update({
        where: { id: c.id },
        data: { status, ackAt: at, reason, reportedState: rep?.state ?? null, reportedLevel: lvl(rep?.level) },
      });
      // stan wyjścia aktualizujemy tylko z raportu urządzenia — nigdy z desiredState
      if (rep) await recordReportedState(tx, device, c.output, rep, at, "ACK");
      const verified = c.output.sensorGpio != null ? "" : " — stan zgłoszony przez urządzenie, niezweryfikowany czujnikiem";
      await logEvent(tx, {
        facilityId: device.facilityId,
        type: status === "ACKED" ? "OUTPUT_COMMAND_ACKED" : "OUTPUT_COMMAND_FAILED",
        severity: status === "ACKED" ? "INFO" : "WARNING",
        timestamp: at,
        actorId: c.actorId,
        deviceId: device.id,
        message:
          status === "ACKED"
            ? `ESP32 potwierdził ustawienie wyjścia GPIO ${c.gpio} (${c.outputKey}: ${rep?.state ?? c.desiredState})${verified}`
            : `ESP32 zgłosił błąd wykonania na GPIO ${c.gpio} (${c.outputKey}): ${reason}`,
        metadata: { commandId: c.id, outputKey: c.outputKey, gpio: c.gpio, action: c.action, reportedState: rep?.state ?? null, reportedLevel: lvl(rep?.level), reason, source: c.source },
      });
      if (c.automationId) {
        await tx.automationRun.updateMany({ where: { commandId: c.id, result: "PENDING" }, data: { result: status, reason } });
      }
      return { status };
    },
    { timeout: 15_000, maxWait: 10_000 },
  );
  if (result === "EXPIRED") throw new AppError("COMMAND_EXPIRED", "Polecenie wygasło");
  return result;
}

// ---------------- DTO dla panelu operatora ----------------

export async function toControlCommands(cmds: DeviceCommand[]): Promise<Ctl.ControlCommand[]> {
  const actorIds = [...new Set(cmds.map((c) => c.actorId).filter((x): x is string => Boolean(x)))];
  const autoIds = [...new Set(cmds.map((c) => c.automationId).filter((x): x is string => Boolean(x)))];
  const [users, autos] = await Promise.all([
    actorIds.length ? prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, displayName: true } }) : [],
    autoIds.length ? prisma.automation.findMany({ where: { id: { in: autoIds } }, select: { id: true, name: true } }) : [],
  ]);
  const uName = new Map(users.map((u) => [u.id, u.displayName]));
  const aName = new Map(autos.map((a) => [a.id, a.name]));
  return cmds.map((c) => ({
    id: c.id,
    outputId: c.outputId,
    outputKey: c.outputKey,
    gpio: c.gpio,
    action: c.action,
    desiredState: c.desiredState,
    durationMs: c.durationMs,
    source: c.source,
    actorId: c.actorId,
    actorName: c.actorId ? (uName.get(c.actorId) ?? null) : null,
    automationId: c.automationId,
    automationName: c.automationId ? (aName.get(c.automationId) ?? null) : null,
    status: c.status,
    createdAt: c.createdAt.toISOString(),
    expiresAt: c.expiresAt.toISOString(),
    deliveredAt: iso(c.deliveredAt),
    deliveryCount: c.deliveryCount,
    ackAt: iso(c.ackAt),
    reason: c.reason,
    reportedState: c.reportedState,
    reportedLevel: lvl(c.reportedLevel),
  }));
}

export async function toControlOutputs(outputs: DeviceOutput[]): Promise<Ctl.ControlOutput[]> {
  const res: Ctl.ControlOutput[] = [];
  for (const o of [...outputs].sort((a, b) => a.gpio - b.gpio)) {
    const [latest, active] = await Promise.all([
      prisma.deviceCommand.findFirst({ where: { outputId: o.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
      activeCommandFor(prisma, o.id),
    ]);
    res.push({
      id: o.id,
      key: o.key,
      kind: o.kind,
      label: o.label,
      gpio: o.gpio,
      activeHigh: o.activeHigh,
      servoClosedDeg: o.servoClosedDeg,
      servoOpenDeg: o.servoOpenDeg,
      pulseMs: o.pulseMs,
      sensorGpio: o.sensorGpio,
      nominalPowerW: o.nominalPowerW,
      enabled: o.enabled,
      reportedState: (o.reportedState as Ctl.ReportedOutputState | null) ?? null,
      reportedLevel: lvl(o.reportedLevel),
      reportedAt: iso(o.reportedAt),
      // bez czujnika zawsze null — nawet gdyby w bazie coś zostało po zdjęciu czujnika
      verifiedState: o.sensorGpio != null ? ((o.verifiedState as Ctl.VerifiedOutputState | null) ?? null) : null,
      verifiedAt: o.sensorGpio != null ? iso(o.verifiedAt) : null,
      desiredState: latest?.desiredState ?? null,
      activeCommand: active ? (await toControlCommands([active]))[0] : null,
    });
  }
  return res;
}

const deviceInclude = { facility: true, zone: true, runtime: true, outputs: true } as const;
type DeviceFull = Prisma.DeviceGetPayload<{ include: typeof deviceInclude }>;

async function summarize(d: DeviceFull, at: Date): Promise<Ctl.ControlDeviceSummary> {
  const pendingCount = await prisma.deviceCommand.count({ where: { deviceId: d.id, status: { in: NT } } });
  return {
    device: toDevice(d, at),
    facilityName: d.facility.name,
    zoneName: d.zone.name,
    lastHeartbeatAt: iso(d.runtime?.lastHeartbeatAt),
    lastPollAt: iso(d.runtime?.lastPollAt),
    firmwareVersion: d.firmwareVersion,
    protocolVersion: d.runtime?.protocolVersion ?? 1,
    configVersion: d.runtime?.configVersion ?? null,
    expectedConfigVersion: configVersion(d.outputs),
    configError: d.runtime?.configError ?? null,
    rssi: d.runtime?.rssi ?? null,
    ip: d.runtime?.ip ?? null,
    uptimeS: d.runtime?.uptimeS ?? null,
    outputs: await toControlOutputs(d.outputs),
    pendingCount,
  };
}

/** Lista urządzeń CONTROL: HTTP_POLL z co najmniej jednym wyjściem. */
export async function listControlDevices(q: { facilityId?: string }, at: Date): Promise<Ctl.ControlDevicesResponse> {
  const devices = await prisma.device.findMany({
    where: { adapter: "HTTP_POLL", outputs: { some: {} }, ...(q.facilityId ? { facilityId: q.facilityId } : {}) },
    include: deviceInclude,
    orderBy: { id: "asc" },
  });
  const items: Ctl.ControlDeviceSummary[] = [];
  for (const d of devices) items.push(await summarize(d, at));
  return { items, serverNow: at.toISOString() };
}

export async function getDeviceDetail(
  deviceId: string,
  at: Date,
  automations: (deviceId: string, at: Date) => Promise<Ctl.AutomationDto[]>,
): Promise<Ctl.ControlDeviceDetail> {
  const d = await prisma.device.findUnique({ where: { id: deviceId }, include: deviceInclude });
  if (!d) throw err.notFound("Urządzenie");
  const [pending, recent] = await Promise.all([
    prisma.deviceCommand.findMany({ where: { deviceId, status: { in: NT } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    prisma.deviceCommand.findMany({ where: { deviceId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 30 }),
  ]);
  return {
    ...(await summarize(d, at)),
    pendingCommands: await toControlCommands(pending),
    recentCommands: await toControlCommands(recent),
    automations: await automations(deviceId, at),
    offlineAfterMs: config.deviceOfflineAfterMs,
    serverNow: at.toISOString(),
  };
}

export async function getCommand(commandId: string, at: Date): Promise<Ctl.ControlCommandStatusResponse> {
  const pre = await prisma.deviceCommand.findUnique({ where: { id: commandId } });
  if (!pre) throw err.notFound("Polecenie");
  await expireDeviceCommands(at, pre.deviceId);
  const c = await prisma.deviceCommand.findUniqueOrThrow({ where: { id: commandId } });
  return { command: (await toControlCommands([c]))[0], serverNow: at.toISOString() };
}

export async function listCommands(deviceId: string, q: { limit: number; status?: Ctl.DeviceCommandStatus }, at: Date): Promise<Ctl.ControlCommandsResponse> {
  const d = await prisma.device.findUnique({ where: { id: deviceId }, select: { id: true } });
  if (!d) throw err.notFound("Urządzenie");
  await expireDeviceCommands(at, deviceId);
  const cmds = await prisma.deviceCommand.findMany({
    where: { deviceId, ...(q.status ? { status: q.status } : {}) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: q.limit,
  });
  return { items: await toControlCommands(cmds) };
}

// ---------------- Konfiguracja wyjść (operator) ----------------

function p2002ToConflict(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
    const target = String((e.meta as { target?: unknown } | undefined)?.target ?? "");
    throw new AppError("INVALID_STATE", "Konflikt konfiguracji wyjść", { reason: target.includes("gpio") ? "GPIO_CONFLICT" : "KEY_TAKEN" });
  }
  throw e;
}

export async function createOutput(user: User, deviceId: string, input: Ctl.OutputInput, at: Date): Promise<Ctl.ControlOutputResponse> {
  const d = await prisma.device.findUnique({ where: { id: deviceId }, include: { outputs: true } });
  if (!d) throw err.notFound("Urządzenie");
  if (d.adapter !== "HTTP_POLL") throw err.validation("Wyjścia GPIO tylko dla urządzeń HTTP_POLL (ESP32)", { reason: "NOT_HTTP_POLL" });
  if (d.outputs.length >= MAX_OUTPUTS_PER_DEVICE) throw err.validation(`Maksymalnie ${MAX_OUTPUTS_PER_DEVICE} wyjść na urządzenie`);
  validateOutputSet([...d.outputs, { key: input.key, gpio: input.gpio, sensorGpio: input.sensorGpio ?? null }]);
  const o = await prisma.deviceOutput.create({ data: { deviceId, ...outputCreateData(input) } }).catch(p2002ToConflict);
  await logEvent(prisma, {
    facilityId: d.facilityId,
    type: "OUTPUT_CONFIGURED",
    timestamp: at,
    actorId: user.id,
    deviceId,
    message: `Dodano wyjście „${o.label}” (${o.kind}, GPIO ${o.gpio}) — ESP32 pobierze nową konfigurację`,
    metadata: { outputId: o.id, key: o.key, kind: o.kind, gpio: o.gpio, sensorGpio: o.sensorGpio },
  });
  return { output: (await toControlOutputs([o]))[0] };
}

export async function updateOutput(user: User, outputId: string, patch: Ctl.OutputPatch, at: Date): Promise<Ctl.ControlOutputResponse> {
  const o = await prisma.deviceOutput.findUnique({ where: { id: outputId }, include: { device: { include: { outputs: true } } } });
  if (!o) throw err.notFound("Wyjście");
  const merged = { key: o.key, gpio: patch.gpio ?? o.gpio, sensorGpio: patch.sensorGpio !== undefined ? patch.sensorGpio : o.sensorGpio };
  validateOutputSet([...o.device.outputs.filter((x) => x.id !== o.id), merged]);
  const data: Prisma.DeviceOutputUpdateInput = {};
  for (const k of ["label", "gpio", "activeHigh", "servoClosedDeg", "servoOpenDeg", "pulseMs", "sensorGpio", "nominalPowerW", "enabled"] as const) {
    if (patch[k] !== undefined) (data as Record<string, unknown>)[k] = patch[k];
  }
  // po zdjęciu czujnika poprzednia weryfikacja traci sens
  if (patch.sensorGpio === null) Object.assign(data, { verifiedState: null, verifiedAt: null });
  const updated = await prisma.deviceOutput.update({ where: { id: outputId }, data }).catch(p2002ToConflict);
  await logEvent(prisma, {
    facilityId: o.device.facilityId,
    type: "OUTPUT_CONFIGURED",
    severity: patch.gpio !== undefined && patch.gpio !== o.gpio ? "WARNING" : "INFO",
    timestamp: at,
    actorId: user.id,
    deviceId: o.deviceId,
    message: `Zmieniono konfigurację wyjścia „${updated.label}” (GPIO ${o.gpio}${updated.gpio !== o.gpio ? ` → ${updated.gpio}` : ""})`,
    metadata: { outputId, changes: patch as Record<string, unknown> },
  });
  return { output: (await toControlOutputs([updated]))[0] };
}

// ---------------- SZACUNEK energii ----------------

export async function getEnergySettings() {
  return prisma.energySettings.upsert({ where: { id: "default" }, create: { id: "default" }, update: {} });
}

export async function updateEnergySettings(user: User, body: { pricePlnPerKwh: number; deviceId?: string }, at: Date): Promise<Ctl.EnergySettingsResponse> {
  const before = await getEnergySettings();
  const s = await prisma.energySettings.update({ where: { id: "default" }, data: { pricePlnPerKwh: body.pricePlnPerKwh, updatedById: user.id } });
  // Event wymaga obiektu: kontekst urządzenia z żądania albo pierwsze urządzenie CONTROL
  const ctx = body.deviceId
    ? await prisma.device.findUnique({ where: { id: body.deviceId }, select: { id: true, facilityId: true } })
    : await prisma.device.findFirst({ where: { adapter: "HTTP_POLL", outputs: { some: {} } }, select: { id: true, facilityId: true }, orderBy: { id: "asc" } });
  if (ctx) {
    await logEvent(prisma, {
      facilityId: ctx.facilityId,
      type: "ENERGY_SETTINGS_CHANGED",
      timestamp: at,
      actorId: user.id,
      deviceId: ctx.id,
      message: `Cena energii do SZACUNKU: ${before.pricePlnPerKwh} → ${s.pricePlnPerKwh} zł/kWh (parametr konfiguracyjny, nie pomiar)`,
      metadata: { from: before.pricePlnPerKwh, to: s.pricePlnPerKwh },
    });
  }
  return { pricePlnPerKwh: s.pricePlnPerKwh };
}

const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

/**
 * Szacowany unikniony koszt: dla każdego ACKED wyłączenia przez automatyzację liczymy minuty do ponownego
 * włączenia (ACK ON lub zgłoszona zmiana na ON), ograniczone baselineOnMin. P[kW] × t[h] × C[zł/kWh].
 * To SZACUNEK — urządzenie nie mierzy zużycia.
 */
export async function energyEstimate(q: { deviceId?: string; from?: string; to?: string }, at: Date): Promise<Ctl.EnergyEstimateResponse> {
  const to = q.to ? new Date(q.to) : at;
  const from = q.from ? new Date(q.from) : new Date(to.getTime() - 30 * 86_400_000);
  if (from >= to) throw err.validation("'from' musi być przed 'to'");
  const settings = await getEnergySettings();
  const outputs = await prisma.deviceOutput.findMany({
    where: { kind: "LIGHT", ...(q.deviceId ? { deviceId: q.deviceId } : {}) },
    orderBy: [{ deviceId: "asc" }, { gpio: "asc" }],
  });
  const items: Ctl.EnergyEstimateItem[] = [];
  for (const o of outputs) {
    const runs = await prisma.automationRun.findMany({
      where: { result: "ACKED", firedAt: { gte: from, lt: to }, automation: { outputId: o.id }, commandId: { not: null } },
      include: { automation: true },
    });
    let minutes = 0;
    let counted = 0;
    for (const run of runs) {
      const cmd = await prisma.deviceCommand.findUnique({ where: { id: run.commandId! } });
      if (!cmd || cmd.action !== "SET_OUTPUT" || cmd.desiredState !== "OFF" || !cmd.ackAt) continue;
      const offAt = cmd.ackAt;
      const [nextOnCmd, nextOnEvt] = await Promise.all([
        prisma.deviceCommand.findFirst({
          where: { outputId: o.id, action: "SET_OUTPUT", desiredState: "ON", status: "ACKED", ackAt: { gt: offAt } },
          orderBy: { ackAt: "asc" },
        }),
        prisma.event.findFirst({
          where: {
            deviceId: o.deviceId,
            type: "OUTPUT_STATE_CHANGED",
            timestamp: { gt: offAt },
            AND: [{ metadata: { path: ["outputId"], equals: o.id } }, { metadata: { path: ["to"], equals: "ON" } }],
          },
          orderBy: { timestamp: "asc" },
        }),
      ]);
      const candidates = [nextOnCmd?.ackAt?.getTime(), nextOnEvt?.timestamp.getTime(), at.getTime()].filter((x): x is number => x !== undefined);
      const nextOnAt = Math.min(...candidates);
      minutes += Math.max(0, Math.min(run.automation.baselineOnMin, (nextOnAt - offAt.getTime()) / 60_000));
      counted++;
    }
    const hours = minutes / 60;
    const kwh = (o.nominalPowerW / 1000) * hours;
    items.push({
      outputId: o.id,
      outputKey: o.key,
      label: o.label,
      nominalPowerW: o.nominalPowerW,
      avoidedHours: round(hours, 3),
      avoidedKwh: round(kwh, 3),
      avoidedCostPln: round(kwh * settings.pricePlnPerKwh, 2),
      runsCounted: counted,
    });
  }
  const totalKwh = items.reduce((s, i) => s + i.avoidedKwh, 0);
  return {
    kind: "ESTIMATE",
    label: ENERGY_ESTIMATE_LABEL,
    pricePlnPerKwh: settings.pricePlnPerKwh,
    formula: "P[kW] × t[h] × C[zł/kWh]",
    from: from.toISOString(),
    to: to.toISOString(),
    items,
    totals: { avoidedKwh: round(totalKwh, 3), avoidedCostPln: round(items.reduce((s, i) => s + i.avoidedCostPln, 0), 2) },
    assumptions: [
      "Moc nominalna wprowadzona przez operatora, nie zmierzona — ESP32 nie mierzy zużycia energii",
      "Cena energii jest parametrem konfiguracyjnym (zł/kWh)",
      "Liczone są tylko wyłączenia przez automatyzację potwierdzone przez ESP32 (ACK)",
      "Czas uniknięty = do ponownego włączenia, maks. bazowy czas świecenia automatyzacji (baselineOnMin)",
      "Stan wyjścia GPIO jest zgłoszony przez urządzenie; bez czujnika nie jest zweryfikowany fizycznie",
    ],
  };
}
