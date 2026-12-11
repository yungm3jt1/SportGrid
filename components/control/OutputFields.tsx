"use client";

import { NumInput, Toggle, TxtInput } from "./shared";
import type { OutputInput, OutputKind } from "./controlApi";

/** Szkic wyjścia w formularzu — puste pola liczbowe jako "" (żeby dało się je wyczyścić podczas edycji). */
export interface OutputDraft {
  key: string;
  kind: OutputKind;
  label: string;
  gpio: number | "";
  activeHigh: boolean;
  servoClosedDeg: number | "";
  servoOpenDeg: number | "";
  pulseMs: number | "";
  sensorGpio: number | "";
  nominalPowerW: number | "";
  enabled: boolean;
}

/** Preset ESP32_LED_SERVO (PLAN §2) — te same wartości co domyślne na serwerze, ale edytowalne przed rejestracją. */
export const PRESET_OUTPUTS: OutputDraft[] = [
  { key: "led", kind: "LIGHT", label: "Oświetlenie obiektu (LED)", gpio: 4, activeHigh: true, servoClosedDeg: 0, servoOpenDeg: 90, pulseMs: 3000, sensorGpio: "", nominalPowerW: 400, enabled: true },
  { key: "servo", kind: "SERVO_ACCESS", label: "Zamek elektroniczny (serwo SG90)", gpio: 18, activeHigh: true, servoClosedDeg: 0, servoOpenDeg: 90, pulseMs: 3000, sensorGpio: "", nominalPowerW: 0, enabled: true },
];

const RESERVED = new Set([6, 7, 8, 9, 10, 11]);

/** Walidacja po stronie UI — ta sama co na serwerze (§4.1), żeby błąd było widać przed wysłaniem. Serwer i tak sprawdza ponownie. */
export function validateOutputs(rows: OutputDraft[]): string | null {
  const used = new Map<number, string>();
  for (const r of rows) {
    if (!/^[a-z][a-z0-9_]{1,23}$/.test(r.key)) return `Klucz „${r.key}”: małe litery/cyfry/_, 2–24 znaki, zaczyna się literą.`;
    if (r.label.trim().length < 2) return `Wyjście ${r.key}: podaj etykietę (min. 2 znaki).`;
    if (r.gpio === "" || r.gpio < 0 || r.gpio > 48) return `Wyjście ${r.key}: GPIO musi być liczbą 0–48.`;
    if (RESERVED.has(r.gpio)) return `Wyjście ${r.key}: GPIO 6–11 są zarezerwowane dla pamięci flash ESP32.`;
    if (used.has(r.gpio)) return `GPIO ${r.gpio} użyte dwukrotnie (${used.get(r.gpio)} i ${r.key}).`;
    used.set(r.gpio, r.key);
  }
  for (const r of rows) {
    if (r.sensorGpio !== "" && used.has(r.sensorGpio)) return `Czujnik wyjścia ${r.key}: GPIO ${r.sensorGpio} jest już wyjściem.`;
    if (r.sensorGpio !== "" && RESERVED.has(r.sensorGpio)) return `Czujnik wyjścia ${r.key}: GPIO 6–11 zarezerwowane.`;
  }
  if (new Set(rows.map((r) => r.key)).size !== rows.length) return "Klucze wyjść muszą być unikalne.";
  return null;
}

export function toOutputInput(r: OutputDraft): OutputInput {
  const base: OutputInput = { key: r.key, kind: r.kind, label: r.label.trim(), gpio: Number(r.gpio), sensorGpio: r.sensorGpio === "" ? null : Number(r.sensorGpio), enabled: r.enabled };
  if (r.kind === "LIGHT") return { ...base, activeHigh: r.activeHigh, nominalPowerW: r.nominalPowerW === "" ? 0 : Number(r.nominalPowerW) };
  return { ...base, servoClosedDeg: Number(r.servoClosedDeg || 0), servoOpenDeg: Number(r.servoOpenDeg || 0), pulseMs: Number(r.pulseMs || 3000) };
}

/** Pola konfiguracji jednego wyjścia (rejestracja + edycja w szczegółach). Klucz jest niezmienny po utworzeniu. */
export function OutputFields({ value, onChange, keyLocked }: { value: OutputDraft; onChange: (v: OutputDraft) => void; keyLocked?: boolean }) {
  const set = <K extends keyof OutputDraft>(k: K, v: OutputDraft[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <TxtInput label="Klucz (w firmware)" value={value.key} onChange={(v) => set("key", v)} disabled={keyLocked} />
      <TxtInput label="Etykieta" value={value.label} onChange={(v) => set("label", v)} className="col-span-2 sm:col-span-3" />
      <NumInput label="GPIO wyjścia" value={value.gpio} min={0} max={48} onChange={(v) => set("gpio", v)} />
      <NumInput label="GPIO czujnika (opcjonalnie)" value={value.sensorGpio} min={0} max={48} onChange={(v) => set("sensorGpio", v)} />
      {value.kind === "LIGHT" ? (
        <>
          <NumInput label="Moc nominalna [W] (do szacunku)" value={value.nominalPowerW} min={0} max={100000} onChange={(v) => set("nominalPowerW", v)} />
          <div className="flex items-end pb-1">
            <Toggle checked={value.activeHigh} onChange={(v) => set("activeHigh", v)} label="Aktywny stan wysoki" />
          </div>
        </>
      ) : (
        <>
          <NumInput label="Kąt zamknięty [°]" value={value.servoClosedDeg} min={0} max={180} onChange={(v) => set("servoClosedDeg", v)} />
          <NumInput label="Kąt otwarty [°]" value={value.servoOpenDeg} min={0} max={180} onChange={(v) => set("servoOpenDeg", v)} />
          <NumInput label="Czas zwolnienia [ms]" value={value.pulseMs} min={500} max={10000} step={100} onChange={(v) => set("pulseMs", v)} />
        </>
      )}
      <div className="col-span-2 flex items-end pb-1 sm:col-span-4">
        <Toggle checked={value.enabled} onChange={(v) => set("enabled", v)} label="Wyjście aktywne" hint="Wyłączone wyjście nie jest wysyłane do ESP32 w konfiguracji." />
      </div>
    </div>
  );
}
