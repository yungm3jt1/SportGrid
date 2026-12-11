"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { Facility } from "@/lib/client";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, CardHeader } from "../ui/Card";
import { SelectField, TextField } from "../ui/Field";
import { Notice } from "../ui/States";
import { controlApi } from "./controlApi";
import { OutputFields, PRESET_OUTPUTS, toOutputInput, validateOutputs, type OutputDraft } from "./OutputFields";
import { CopyBox, ErrorLine } from "./shared";

interface Created {
  deviceId: string;
  name: string;
  token: string;
  outputs: OutputDraft[];
}

/** Fragment config.h do wklejenia — BACKEND_URL musi być adresem LAN laptopa, nie „localhost” (ESP32 to inny host). */
export function configSnippet(deviceId: string, token: string, outputs: { key: string; kind: string; gpio: number | "" }[] = PRESET_OUTPUTS) {
  const origin = typeof window !== "undefined" ? window.location.origin : "http://192.168.0.233:3100";
  const isLocal = /localhost|127\.0\.0\.1/.test(origin);
  const backend = isLocal ? origin.replace(/localhost|127\.0\.0\.1/, "<IP-LAN-laptopa>") : origin;
  const led = outputs.find((o) => o.kind === "LIGHT")?.gpio ?? 4;
  const servo = outputs.find((o) => o.kind === "SERVO_ACCESS")?.gpio ?? 18;
  return [
    `#define WIFI_SSID "<twoja-siec-2.4GHz>"`,
    `#define WIFI_PASS "<haslo>"`,
    `#define BACKEND_URL "${backend}"${isLocal ? "   // ipconfig → adapter Wi-Fi; ESP32 nie widzi localhost" : ""}`,
    `#define DEVICE_ID "${deviceId}"`,
    `#define DEVICE_TOKEN "${token}"`,
    `#define DEFAULT_LED_GPIO ${led}`,
    `#define DEFAULT_SERVO_GPIO ${servo}`,
    `#define SERVO_CLOSED_DEG 0`,
    `#define SERVO_OPEN_DEG 90`,
  ].join("\n");
}

/**
 * Rejestracja ESP32 w dowolnym obiekcie bez zmiany kodu źródłowego.
 * Token wraca z API tylko raz (w bazie jest wyłącznie hash) — dlatego pokazujemy go od razu z kopiowaniem.
 */
export function RegisterDeviceForm({ facilities }: { facilities: Facility[] }) {
  const [facilityId, setFacilityId] = useState(facilities[0]?.id ?? "");
  const facility = facilities.find((f) => f.id === facilityId);
  const [zoneId, setZoneId] = useState(facility?.zones[0]?.id ?? "");
  const [name, setName] = useState("Sterownik ESP32 — hala");
  const [id, setId] = useState("");
  const [outputs, setOutputs] = useState<OutputDraft[]>(PRESET_OUTPUTS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [localErr, setLocalErr] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);

  // zmiana obiektu → domyślnie pierwsza strefa tego obiektu (strefa musi należeć do obiektu)
  useEffect(() => {
    setZoneId(facility?.zones[0]?.id ?? "");
  }, [facility]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const v = validateOutputs(outputs) ?? (!zoneId ? "Wybierz strefę." : id && !/^dev-[a-z0-9-]{3,56}$/.test(id) ? "Identyfikator: format dev-… (małe litery, cyfry, myślniki)." : null);
    setLocalErr(v);
    if (v) return;
    setBusy(true);
    try {
      const res = await controlApi.registerDevice(facilityId, {
        ...(id ? { id } : {}),
        zoneId,
        name: name.trim(),
        kind: "LIGHT",
        adapter: "HTTP_POLL",
        capabilities: ["LIGHT"],
        outputs: outputs.map(toOutputInput),
      });
      if (!res.deviceToken) throw new Error("Serwer nie zwrócił tokenu urządzenia");
      setCreated({ deviceId: res.device.id, name: res.device.name ?? name, token: res.deviceToken, outputs });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <Card>
        <CardHeader title={`Zarejestrowano: ${created.name}`} description={<span className="font-mono">{created.deviceId}</span>} />
        <div className="space-y-4 p-4">
          <Notice tone="warn" title="Token wyświetlany jednorazowo — wklej do config.h (DEVICE_TOKEN)">
            Po opuszczeniu tej strony tokenu nie da się odczytać ponownie (serwer przechowuje tylko skrót). Jeśli go zgubisz, wygeneruj nowy w szczegółach urządzenia.
          </Notice>
          <CopyBox label="Token urządzenia" value={created.token} testId="device-token" />
          <CopyBox label="Gotowy fragment config.h" value={configSnippet(created.deviceId, created.token, created.outputs)} multiline testId="config-snippet" />
          <div className="flex flex-wrap gap-2">
            <Link href={`/operator/devices/${encodeURIComponent(created.deviceId)}`} className="inline-flex h-10 items-center rounded-md bg-brand px-4 text-[15px] font-medium text-white hover:bg-brand-hover">
              Przejdź do sterowania urządzeniem
            </Link>
            <Link href="/operator/devices" className="inline-flex h-10 items-center rounded-md border border-line-strong px-4 text-[15px] hover:bg-sunken">
              Wróć do dyspozytorni
            </Link>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <Card>
        <CardHeader title="Przypisanie" description="Urządzenie można później przenieść do innego obiektu w jego szczegółach." />
        <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
          <SelectField label="Obiekt" value={facilityId} onChange={(e) => setFacilityId(e.target.value)} options={facilities.map((f) => ({ value: f.id, label: f.name }))} />
          <SelectField
            label="Strefa"
            value={zoneId}
            onChange={(e) => setZoneId(e.target.value)}
            options={(facility?.zones ?? []).map((z) => ({ value: z.id, label: z.name }))}
            hint="Strefa decyduje o regule „tylko bez aktywnej rezerwacji” w automatyzacjach."
          />
          <TextField label="Nazwa" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} />
          <TextField label="Identyfikator (opcjonalnie)" value={id} onChange={(e) => setId(e.target.value.trim())} placeholder="dev-esp32-hall-01" hint="Puste = nadany przez serwer. To samo wpisujesz jako DEVICE_ID w config.h." />
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Wyjścia (preset LED + serwo)"
          description="Numery GPIO trafiają do ESP32 w konfiguracji (GET /config) — zmiana nie wymaga ponownego wgrywania firmware'u."
          action={
            <Button size="sm" variant="ghost" onClick={() => setOutputs(PRESET_OUTPUTS)}>
              Przywróć preset
            </Button>
          }
        />
        <div className="space-y-4 p-4">
          {outputs.map((o, i) => (
            <fieldset key={i} className="rounded-md border border-line p-3">
              <legend className="flex items-center gap-2 px-1 text-sm font-semibold">
                {o.kind === "LIGHT" ? "Oświetlenie (LED)" : "Zamek (serwo SG90)"} <Badge tone="neutral">{o.kind}</Badge>
              </legend>
              <OutputFields value={o} onChange={(nv) => setOutputs((prev) => prev.map((p, j) => (j === i ? nv : p)))} />
            </fieldset>
          ))}
          <p className="text-xs text-ink-muted">
            Moc nominalna służy wyłącznie do SZACUNKU unikniętego kosztu (np. 400 W = oświetlenie hali), to nie jest moc diody demonstracyjnej i nie jest mierzona. Niskie napięcie — nigdy nie podłączaj ESP32 do sieci 230 V.
          </p>
        </div>
      </Card>

      {localErr && (
        <p role="alert" className="rounded-md border border-danger/25 bg-danger-soft px-3 py-2 text-sm">
          {localErr}
        </p>
      )}
      <ErrorLine error={error} />
      <Button type="submit" loading={busy} disabled={!facilityId}>
        Zarejestruj ESP32
      </Button>
    </form>
  );
}
