"use client";

import { useEffect, useState } from "react";
import type { Facility } from "@/lib/client";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, CardHeader } from "../ui/Card";
import { SelectField } from "../ui/Field";
import { Notice } from "../ui/States";
import { controlApi, type ControlDeviceDetail, type ControlOutput, type OutputKind } from "./controlApi";
import { OutputFields, toOutputInput, validateOutputs, type OutputDraft } from "./OutputFields";
import { configSnippet } from "./RegisterDeviceForm";
import { CopyBox, ErrorLine } from "./shared";

const toDraft = (o: ControlOutput): OutputDraft => ({
  key: o.key,
  kind: o.kind,
  label: o.label,
  gpio: o.gpio,
  activeHigh: o.activeHigh,
  servoClosedDeg: o.servoClosedDeg,
  servoOpenDeg: o.servoOpenDeg,
  pulseMs: o.pulseMs,
  sensorGpio: o.sensorGpio ?? "",
  nominalPowerW: o.nominalPowerW,
  enabled: o.enabled,
});

/** Edycja jednego wyjścia. Zmiana GPIO zmienia configVersion — ESP32 sam pobierze nową konfigurację przy heartbeacie. */
function OutputEditor({ output, all, onSaved }: { output: ControlOutput; all: ControlOutput[]; onSaved: () => void }) {
  const [draft, setDraft] = useState<OutputDraft>(() => toDraft(output));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [ok, setOk] = useState(false);

  async function save() {
    const others = all.filter((o) => o.id !== output.id).map(toDraft);
    const v = validateOutputs([...others, draft]);
    if (v) return setError(new Error(v));
    setBusy(true);
    setError(null);
    setOk(false);
    try {
      // klucz jest niezmienny (firmware adresuje wyjścia po kluczu) — nie wysyłamy go w PATCH
      const { key: _key, kind: _kind, ...rest } = toOutputInput(draft);
      void _key;
      void _kind;
      await controlApi.updateOutput(output.id, rest);
      setOk(true);
      onSaved();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset className="space-y-3 rounded-md border border-line p-3">
      <legend className="flex items-center gap-2 px-1 text-sm font-semibold">
        {output.label} <Badge tone="neutral">{output.kind}</Badge>
      </legend>
      <OutputFields value={draft} onChange={setDraft} keyLocked />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={save} loading={busy}>
          Zapisz wyjście
        </Button>
        <span role="status" aria-live="polite" className="text-xs text-ink-muted">
          {ok ? "Zapisano — ESP32 pobierze konfigurację przy najbliższym heartbeacie" : ""}
        </span>
      </div>
      {error != null && <ErrorLine error={error} />}
    </fieldset>
  );
}

function AddOutput({ deviceId, all, onSaved }: { deviceId: string; all: ControlOutput[]; onSaved: () => void }) {
  const blank = (kind: OutputKind): OutputDraft => ({
    key: kind === "LIGHT" ? "led2" : "servo2",
    kind,
    label: kind === "LIGHT" ? "Oświetlenie dodatkowe" : "Zamek dodatkowy (serwo)",
    gpio: "",
    activeHigh: true,
    servoClosedDeg: 0,
    servoOpenDeg: 90,
    pulseMs: 3000,
    sensorGpio: "",
    nominalPowerW: 0,
    enabled: true,
  });
  const [draft, setDraft] = useState<OutputDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  if (!draft)
    return (
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => setDraft(blank("LIGHT"))}>
          Dodaj wyjście LED
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setDraft(blank("SERVO_ACCESS"))}>
          Dodaj wyjście serwo
        </Button>
      </div>
    );

  async function create() {
    const v = validateOutputs([...all.map(toDraft), draft!]);
    if (v) return setError(new Error(v));
    setBusy(true);
    setError(null);
    try {
      await controlApi.createOutput(deviceId, toOutputInput(draft!));
      setDraft(null);
      onSaved();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset className="space-y-3 rounded-md border border-dashed border-line-strong p-3">
      <legend className="px-1 text-sm font-semibold">Nowe wyjście ({draft.kind})</legend>
      <OutputFields value={draft} onChange={setDraft} />
      <div className="flex gap-2">
        <Button size="sm" onClick={create} loading={busy}>
          Dodaj
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
          Anuluj
        </Button>
      </div>
      {error != null && <ErrorLine error={error} />}
    </fieldset>
  );
}

/** Przeniesienie do innego obiektu/strefy — bez zmian w kodzie; backend zapisuje zdarzenie DEVICE_REASSIGNED. */
function Reassign({ detail, facilities, onSaved }: { detail: ControlDeviceDetail; facilities: Facility[]; onSaved: () => void }) {
  const [facilityId, setFacilityId] = useState(detail.device.facilityId);
  const facility = facilities.find((f) => f.id === facilityId);
  const [zoneId, setZoneId] = useState(detail.device.zoneId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!facility?.zones.some((z) => z.id === zoneId)) setZoneId(facility?.zones[0]?.id ?? "");
  }, [facility, zoneId]);
  const changed = facilityId !== detail.device.facilityId || zoneId !== detail.device.zoneId;

  async function save() {
    setBusy(true);
    setError(null);
    setOk(false);
    try {
      await controlApi.updateDevice(detail.device.id, { facilityId, zoneId });
      setOk(true);
      onSaved();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">Przenieś do obiektu</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SelectField label="Obiekt" value={facilityId} onChange={(e) => setFacilityId(e.target.value)} options={facilities.map((f) => ({ value: f.id, label: f.name }))} />
        <SelectField label="Strefa" value={zoneId} onChange={(e) => setZoneId(e.target.value)} options={(facility?.zones ?? []).map((z) => ({ value: z.id, label: z.name }))} />
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" onClick={save} loading={busy} disabled={!changed || !zoneId}>
          Przenieś
        </Button>
        <span role="status" aria-live="polite" className="text-xs text-ink-muted">{ok ? "Przeniesiono" : ""}</span>
      </div>
      {error != null && <ErrorLine error={error} />}
    </div>
  );
}

/** Rotacja tokenu — potwierdzenie wbudowane w stronę (confirm() jest niedostępny w niektórych widokach). Stary token przestaje działać. */
function RotateToken({ deviceId, outputs }: { deviceId: string; outputs: ControlOutput[] }) {
  const [step, setStep] = useState<"idle" | "confirm">("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [token, setToken] = useState<string | null>(null);

  async function rotate() {
    setBusy(true);
    setError(null);
    try {
      const res = await controlApi.rotateToken(deviceId);
      if (!res.deviceToken) throw new Error("Serwer nie zwrócił tokenu");
      setToken(res.deviceToken);
      setStep("idle");
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">Token urządzenia</p>
      {token ? (
        <>
          <Notice tone="warn" title="Token wyświetlany jednorazowo — wklej do config.h (DEVICE_TOKEN)">
            Poprzedni token już nie działa — ESP32 dostanie 401, dopóki nie wgrasz nowego.
          </Notice>
          <CopyBox label="Nowy token" value={token} testId="rotated-token" />
          <CopyBox label="Fragment config.h" value={configSnippet(deviceId, token, outputs)} multiline />
        </>
      ) : step === "confirm" ? (
        <div role="alertdialog" aria-label="Potwierdź rotację tokenu" className="space-y-2 rounded-md border border-warn/30 bg-warn-soft p-3 text-sm">
          <p>Wygenerować nowy token? Obecny ESP32 straci połączenie (401) do czasu wgrania nowego tokenu.</p>
          <div className="flex gap-2">
            <Button size="sm" variant="danger" onClick={rotate} loading={busy}>
              Tak, wygeneruj nowy token
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setStep("idle")}>
              Anuluj
            </Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => setStep("confirm")}>
          Wygeneruj nowy token
        </Button>
      )}
      {error != null && <ErrorLine error={error} />}
    </div>
  );
}

export function DeviceConfigCard({ detail, facilities, onChanged }: { detail: ControlDeviceDetail; facilities: Facility[]; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <CardHeader
        title="Konfiguracja"
        description="Wyjścia i numery GPIO (zapisane w bazie, wysyłane do ESP32), przypisanie do obiektu, token."
        action={
          <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? "Zwiń" : "Rozwiń"}
          </Button>
        }
      />
      {open && (
        <div className="space-y-5 p-4">
          <div className="space-y-3">
            {detail.outputs.map((o) => (
              // szkic edycji nie jest nadpisywany pollingiem — operator nie traci wpisywanych wartości
              <OutputEditor key={o.id} output={o} all={detail.outputs} onSaved={onChanged} />
            ))}
            <AddOutput deviceId={detail.device.id} all={detail.outputs} onSaved={onChanged} />
          </div>
          <hr className="border-line" />
          <Reassign detail={detail} facilities={facilities} onSaved={onChanged} />
          <hr className="border-line" />
          <RotateToken deviceId={detail.device.id} outputs={detail.outputs} />
        </div>
      )}
    </Card>
  );
}
