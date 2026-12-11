/** Konfiguracja z env — jedno miejsce, z bezpiecznymi wartościami domyślnymi dla dev. */

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

/** Wartość, którą trzeba jawnie ustawić, by tryb demo zadziałał w buildzie produkcyjnym (next start). */
export const DEMO_DEPLOYMENT_ACK = "synthetic-local-demo";

const isProduction = () => process.env.NODE_ENV === "production";
let warnedDemoBlocked = false;

/**
 * Tryb demo (logowanie jednym kliknięciem jako dowolne konto + zegar demo).
 * Zabezpieczenie przed przypadkowym włączeniem w produkcji: przy NODE_ENV=production wymaga DODATKOWO
 * DEMO_DEPLOYMENT_ACK=synthetic-local-demo (ustawiają je tylko skrypty demo/E2E, nie .env.example).
 * Drugi poziom: demo-login działa wyłącznie na bazie z markerem syntetycznego seeda (SeedInfo).
 */
export function isDemoModeEnabled(): boolean {
  if ((process.env.DEMO_MODE ?? "false").toLowerCase() !== "true") return false;
  if (isProduction() && process.env.DEMO_DEPLOYMENT_ACK !== DEMO_DEPLOYMENT_ACK) {
    if (!warnedDemoBlocked) {
      warnedDemoBlocked = true;
      console.warn("[config] DEMO_MODE=true zignorowane w produkcji (brak DEMO_DEPLOYMENT_ACK) — tryb demo wyłączony.");
    }
    return false;
  }
  return true;
}

const DEV_PLACEHOLDER_SECRETS = new Set([
  "dev-only-change-me-dev-only-change-me-0000",
  "dev-only-ticket-hmac-secret-change-me",
  "0".repeat(64),
]);

/** W produkcji (poza potwierdzonym demo na danych syntetycznych) odrzucamy znane wartości deweloperskie. */
function rejectPlaceholder(name: string, value: string): void {
  if (isProduction() && !isDemoModeEnabled() && DEV_PLACEHOLDER_SECRETS.has(value)) {
    throw new Error(`${name} ma wartość deweloperską z .env.example — ustaw prawdziwy sekret w produkcji`);
  }
}

export const config = {
  get demoMode(): boolean {
    return isDemoModeEnabled();
  },
  get holdMinutes(): number {
    return 15;
  },
  get sessionTtlHours(): number {
    return int("SESSION_TTL_HOURS", 12);
  },
  get deviceOfflineAfterMs(): number {
    return int("DEVICE_OFFLINE_AFTER_MS", 30_000);
  },
  get unlockCommandTtlMs(): number {
    return int("UNLOCK_COMMAND_TTL_MS", 15_000);
  },
  /** [v0.4] TTL polecenia SET_OUTPUT (termin na ACK ESP32); offline => polecenie czeka i wygasa */
  get outputCommandTtlMs(): number {
    return int("OUTPUT_COMMAND_TTL_MS", 30_000);
  },
  /** [v0.4] TTL impulsu serwa zamka — krótki jak UNLOCK (bezpieczeństwo dostępu) */
  get servoCommandTtlMs(): number {
    return int("SERVO_COMMAND_TTL_MS", 15_000);
  },
  /** [v0.4] okres schedulera CONTROL (wygaszanie, automatyzacje, wykrywanie offline) */
  get controlTickMs(): number {
    return int("CONTROL_TICK_MS", 5_000);
  },
  /** Ile ms po wydaniu komendy wirtualne urządzenie „wykonuje” impuls */
  get virtualDeviceLatencyMs(): number {
    return int("VIRTUAL_DEVICE_LATENCY_MS", 1_200);
  },
  /** Bilet ważny od (start - X) do (end + Y) */
  get ticketEarlyMinutes(): number {
    return 15;
  },
  get ticketLateMinutes(): number {
    return 15;
  },
  get ticketHmacSecret(): string {
    const s = process.env.TICKET_HMAC_SECRET;
    if (!s || s.length < 16) {
      if (process.env.NODE_ENV === "production") throw new Error("TICKET_HMAC_SECRET is required");
      return "dev-only-ticket-hmac-secret-change-me";
    }
    rejectPlaceholder("TICKET_HMAC_SECRET", s);
    return s;
  },
  get ticketEncKey(): Buffer {
    const hex = process.env.TICKET_ENC_KEY_HEX ?? "";
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
      if (process.env.NODE_ENV === "production") throw new Error("TICKET_ENC_KEY_HEX (32 bytes hex) is required");
      return Buffer.alloc(32, 7);
    }
    rejectPlaceholder("TICKET_ENC_KEY_HEX", hex);
    return Buffer.from(hex, "hex");
  },
  get optimizerMaxRequests(): number {
    return int("OPTIMIZER_MAX_REQUESTS", 500);
  },
  get optimizerTimeLimitMs(): number {
    return int("OPTIMIZER_TIME_LIMIT_MS", 3_000);
  },
};
