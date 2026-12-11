/**
 * TRYB PREZENTACJI (demo na scenie) — działa wyłącznie przy DEMO_MODE (ta sama blokada co logowanie demo).
 *
 * Po co: żeby pokaz na żywo nie potykał się o reguły, które w prawdziwym systemie są słuszne, ale na scenie
 * przeszkadzają (minimalne wyprzedzenie, limit blokad, „tylko dla grup”, bilet ważny dopiero 15 min przed
 * startem, zamek-symulator wyłączony od wczoraj). Włącza go operator w Ustawieniach.
 *
 * Stan trzymamy w pliku (.demo-stage.json w katalogu projektu), a zegar liczymy jako
 * „godzina docelowa + realny czas od włączenia”. Restart serwera NIE cofa więc zegara — to był powód,
 * dla którego blokady terminów „z przyszłości” zapychały limit 3 aktywnych blokad.
 */
import fs from "node:fs";
import path from "node:path";

export interface DemoStageState {
  enabled: boolean;
  /** Chwila (ms UTC), którą zegar serwera pokazywał w momencie włączenia. */
  clockBaseMs: number;
  /** Realny czas (ms) włączenia — od niego zegar płynie dalej. */
  setAtMs: number;
  /** Urządzenia UNLOCK przełączone na czas trybu z HTTP_POLL na VIRTUAL (przywracane przy wyłączeniu). */
  switchedDevices: string[];
}

const FILE = path.join(process.cwd(), ".demo-stage.json");
const OFF: DemoStageState = { enabled: false, clockBaseMs: 0, setAtMs: 0, switchedDevices: [] };

// Cache na proces (Next ładuje trasy w osobnych bundlach — globalThis jest wspólny).
const g = globalThis as unknown as { __sgDemoStage?: { state: DemoStageState; readAt: number } };

function demoAllowed(): boolean {
  if ((process.env.DEMO_MODE ?? "false").toLowerCase() !== "true") return false;
  if (process.env.NODE_ENV === "production" && process.env.DEMO_DEPLOYMENT_ACK !== "synthetic-local-demo") return false;
  // testy nigdy nie korzystają z trybu prezentacji
  if (process.env.NODE_ENV === "test" || process.env.VITEST === "true") return false;
  return true;
}

export function getDemoStage(): DemoStageState {
  if (!demoAllowed()) return OFF;
  const c = g.__sgDemoStage;
  if (c && Date.now() - c.readAt < 1000) return c.state;
  let state = OFF;
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, "utf8")) as Partial<DemoStageState>;
    if (raw && typeof raw.enabled === "boolean") {
      state = {
        enabled: raw.enabled,
        clockBaseMs: Number(raw.clockBaseMs) || 0,
        setAtMs: Number(raw.setAtMs) || 0,
        switchedDevices: Array.isArray(raw.switchedDevices) ? raw.switchedDevices.map(String) : [],
      };
    }
  } catch {
    /* brak pliku = tryb wyłączony */
  }
  g.__sgDemoStage = { state, readAt: Date.now() };
  return state;
}

export function isDemoStageOn(): boolean {
  return getDemoStage().enabled;
}

/** Zegar trybu prezentacji albo null (gdy wyłączony). */
export function demoStageNowMs(): number | null {
  const s = getDemoStage();
  if (!s.enabled || !s.clockBaseMs) return null;
  return s.clockBaseMs + (Date.now() - s.setAtMs);
}

export function writeDemoStage(state: DemoStageState): void {
  fs.writeFileSync(FILE, JSON.stringify(state, null, 2), "utf8");
  g.__sgDemoStage = { state, readAt: Date.now() };
}
