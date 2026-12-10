/** Konfiguracja z env — jedno miejsce, z bezpiecznymi wartościami domyślnymi dla dev. */

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export const config = {
  get demoMode(): boolean {
    return (process.env.DEMO_MODE ?? "false").toLowerCase() === "true";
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
    return s;
  },
  get ticketEncKey(): Buffer {
    const hex = process.env.TICKET_ENC_KEY_HEX ?? "";
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
      if (process.env.NODE_ENV === "production") throw new Error("TICKET_ENC_KEY_HEX (32 bytes hex) is required");
      return Buffer.alloc(32, 7);
    }
    return Buffer.from(hex, "hex");
  },
  get optimizerMaxRequests(): number {
    return int("OPTIMIZER_MAX_REQUESTS", 500);
  },
  get optimizerTimeLimitMs(): number {
    return int("OPTIMIZER_TIME_LIMIT_MS", 3_000);
  },
};
