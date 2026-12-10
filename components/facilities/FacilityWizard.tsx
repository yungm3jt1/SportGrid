"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  addDaysYmd,
  BLOCK_TYPE_LABEL,
  FACILITY_KIND_LABEL,
  formatDuration,
  formatPrice,
  formatYmd,
  getApi,
  SPORT_LABEL,
  userMessage,
  warsawToUtc,
  warsawYmd,
  type Facility,
  type School,
} from "@/lib/client";
import { loadCatalog } from "@/lib/client/catalog";
import { useSession } from "../auth/Session";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { SelectField, TextField } from "../ui/Field";
import { Notice } from "../ui/States";
import { cn } from "../ui/cn";
import {
  key,
  TEMPLATES,
  templateDraft,
  validate,
  WEEKDAYS,
  type DeviceDraft,
  type FacilityDraft,
  type ResourceDraft,
  type TemplateId,
} from "./templates";

const STEPS = ["Rodzaj obiektu", "Dane i zasady", "Strefy i urządzenia", "Zasoby do rezerwacji", "Godziny i pierwszeństwo szkoły", "Podsumowanie"] as const;
const KNOWN_SPORTS = ["FOOTBALL", "FUTSAL", "BASKETBALL", "VOLLEYBALL", "BADMINTON", "FITNESS", "SWIMMING", "TENNIS"];
const HORIZON_DAYS = 28;

/** Pola błędów pokazywane na danym kroku. */
const STEP_FIELDS: string[][] = [[], ["schoolId", "name", "addressLabel", "maxPeople"], ["zones", "devices"], ["resources"], ["windows", "protectedPeriods"], []];

export function FacilityWizard({ schools, onCreated }: { schools: School[]; onCreated?: (f: Facility) => void }) {
  const { serverNow } = useSession();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<FacilityDraft>(() => templateDraft("PITCH", schools[0]?.id ?? ""));
  const [showErrors, setShowErrors] = useState(false);
  const errors = useMemo(() => validate(draft), [draft]);
  const stepErrors = STEP_FIELDS[step].filter((f) => errors[f]);
  const today = warsawYmd(new Date(serverNow()));
  const range = { from: today, to: addDaysYmd(today, HORIZON_DAYS - 1) };

  const set = <K extends keyof FacilityDraft>(k: K, v: FacilityDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  function next() {
    if (stepErrors.length) {
      setShowErrors(true);
      return;
    }
    setShowErrors(false);
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  }

  const err = (f: string) => (showErrors ? errors[f] : undefined);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[220px_1fr]">
      <nav aria-label="Kroki kreatora" className="lg:sticky lg:top-4 lg:self-start">
        <ol className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
          {STEPS.map((s, i) => (
            <li key={s} className="shrink-0">
              <button
                type="button"
                onClick={() => (i <= step || STEP_FIELDS.slice(0, i).every((fs) => fs.every((f) => !errors[f])) ? setStep(i) : undefined)}
                aria-current={i === step ? "step" : undefined}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm",
                  i === step ? "bg-brand-soft font-medium text-brand-ink" : "text-ink-muted hover:bg-sunken",
                )}
              >
                <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-xs", i < step ? "bg-brand text-white" : i === step ? "bg-brand text-white" : "bg-sunken text-ink-muted")}>
                  {i < step ? "✓" : i + 1}
                </span>
                {s}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <Card className="min-w-0 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">{STEPS[step]}</h2>
        <div className="mt-4">
          {step === 0 && <TemplateStep value={draft.template} onPick={(t) => setDraft(templateDraft(t, draft.schoolId))} />}
          {step === 1 && <BasicsStep draft={draft} set={set} schools={schools} err={err} />}
          {step === 2 && <ZonesStep draft={draft} setDraft={setDraft} err={err} />}
          {step === 3 && <ResourcesStep draft={draft} setDraft={setDraft} err={err} />}
          {step === 4 && <HoursStep draft={draft} setDraft={setDraft} err={err} range={range} />}
          {step === 5 && <SaveStep draft={draft} schools={schools} range={range} errors={errors} onCreated={onCreated} setActivate={(v) => set("activate", v)} />}
        </div>
        {showErrors && stepErrors.length > 0 && (
          <div className="mt-4">
            <Notice tone="danger" title="Popraw dane, aby przejść dalej">
              <ul className="list-disc pl-5">
                {stepErrors.map((f) => (
                  <li key={f}>{errors[f]}</li>
                ))}
              </ul>
            </Notice>
          </div>
        )}
        {step < STEPS.length - 1 && (
          <div className="mt-6 flex justify-between gap-2 border-t border-line pt-4">
            <Button variant="secondary" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
              Wstecz
            </Button>
            <Button onClick={next} data-testid="wizard-next">
              Dalej
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ---------------- kroki ---------------- */

function TemplateStep({ value, onPick }: { value: TemplateId; onPick: (t: TemplateId) => void }) {
  return (
    <div className="space-y-3">
      <p className="text-[15px] text-ink-muted">
        Szablon wypełnia typową konfigurację — każdą wartość zmienisz w kolejnych krokach. Ten sam model danych obsługuje dowolny obiekt: liczba zasobów, tryb rezerwacji,
        długość slotu, cena, nadzór i strefy dostępu.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Rodzaj obiektu">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={value === t.id}
            onClick={() => onPick(t.id)}
            data-testid={`template-${t.id}`}
            className={cn(
              "rounded-lg border p-4 text-left transition-colors",
              value === t.id ? "border-brand bg-brand-soft/60 ring-1 ring-brand" : "border-line bg-surface hover:border-brand/40",
            )}
          >
            <p className="font-semibold">{t.title}</p>
            <p className="mt-0.5 text-sm text-ink-muted">{t.summary}</p>
            <ul className="mt-2 space-y-0.5 text-sm">
              {t.traits.map((x) => (
                <li key={x} className="flex gap-1.5">
                  <span aria-hidden="true" className="text-brand">
                    •
                  </span>
                  {x}
                </li>
              ))}
            </ul>
          </button>
        ))}
      </div>
    </div>
  );
}

type SetFn = <K extends keyof FacilityDraft>(k: K, v: FacilityDraft[K]) => void;
type ErrFn = (f: string) => string | undefined;

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode }) {
  return (
    <label className="flex items-start gap-2.5 text-[15px]">
      <input type="checkbox" className="mt-1 size-4 accent-brand" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <span className="block text-sm text-ink-muted">{hint}</span>}
      </span>
    </label>
  );
}

function BasicsStep({ draft, set, schools, err }: { draft: FacilityDraft; set: SetFn; schools: School[]; err: ErrFn }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <SelectField
          label="Szkoła-gospodarz"
          value={draft.schoolId}
          onChange={(e) => set("schoolId", e.target.value)}
          options={schools.map((s) => ({ value: s.id, label: s.name }))}
          hint="Szkoła ma pierwszeństwo — jej zajęcia blokują rezerwacje mieszkańców."
          error={err("schoolId")}
        />
      </div>
      <TextField label="Nazwa obiektu" value={draft.name} onChange={(e) => set("name", e.target.value)} error={err("name")} />
      <TextField label="Adres" value={draft.addressLabel} onChange={(e) => set("addressLabel", e.target.value)} placeholder="np. ul. Przykładowa 1 (adres fikcyjny)" error={err("addressLabel")} />
      <TextField
        label="Maks. liczba osób na obiekcie"
        type="number"
        min={1}
        max={500}
        value={draft.maxPeople}
        onChange={(e) => set("maxPeople", Number(e.target.value))}
        error={err("maxPeople")}
      />
      <TextField
        label="Przerwa między rezerwacjami (min)"
        type="number"
        min={0}
        max={120}
        step={5}
        value={draft.bufferMinutes}
        onChange={(e) => set("bufferMinutes", Number(e.target.value))}
        hint="Czas na wyjście grupy, sprzątanie lub zmianę wody."
      />
      <SelectField
        label="Kto może rezerwować"
        value={draft.bookingMode}
        onChange={(e) => set("bookingMode", e.target.value as FacilityDraft["bookingMode"])}
        options={[
          { value: "INSTANT", label: "Każdy mieszkaniec" },
          { value: "GROUPS_ONLY", label: "Tylko zarejestrowane grupy" },
        ]}
      />
      <div className="space-y-3 sm:col-span-2">
        <Toggle
          checked={draft.requiresStaff}
          onChange={(v) => set("requiresStaff", v)}
          label="Wymagany nadzór (ratownik / instruktor)"
          hint="Terminy powstają tylko w godzinach dyżuru — godziny udostępnienia oznaczają dyżur."
        />
        <Toggle checked={draft.stepFreeAccess} onChange={(v) => set("stepFreeAccess", v)} label="Wejście bez schodów" />
        <Toggle checked={draft.accessibleToilet} onChange={(v) => set("accessibleToilet", v)} label="Toaleta dostosowana dla osób z niepełnosprawnościami" />
      </div>
    </div>
  );
}

const DEVICE_KIND_LABEL: Record<DeviceDraft["kind"], string> = { LOCK: "Zamek drzwi", GATE: "Zamek bramy", TURNSTILE: "Kołowrót", LIGHT: "Oświetlenie", SENSOR: "Licznik wejść" };

function ZonesStep({ draft, setDraft, err }: { draft: FacilityDraft; setDraft: React.Dispatch<React.SetStateAction<FacilityDraft>>; err: ErrFn }) {
  const zoneName = (k: string) => draft.zones.find((z) => z.key === k)?.name ?? "";
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div>
          <h3 className="font-medium">Strefy dostępu</h3>
          <p className="text-sm text-ink-muted">Części obiektu, które bilet może otworzyć. Reszta szkoły pozostaje zamknięta.</p>
        </div>
        <ul className="space-y-2">
          {draft.zones.map((z, i) => (
            <li key={z.key} className="flex items-end gap-2">
              <div className="flex-1">
                <TextField
                  label={`Strefa ${i + 1}`}
                  value={z.name}
                  onChange={(e) => setDraft((d) => ({ ...d, zones: d.zones.map((x) => (x.key === z.key ? { ...x, name: e.target.value } : x)) }))}
                />
              </div>
              <Button
                variant="ghost"
                aria-label={`Usuń strefę ${z.name}`}
                disabled={draft.zones.length <= 1}
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    zones: d.zones.filter((x) => x.key !== z.key),
                    resources: d.resources.map((r) => ({ ...r, zoneKeys: r.zoneKeys.filter((k) => k !== z.key) })),
                    devices: d.devices.filter((x) => x.zoneKey !== z.key),
                  }))
                }
              >
                Usuń
              </Button>
            </li>
          ))}
        </ul>
        <Button variant="secondary" size="sm" onClick={() => setDraft((d) => ({ ...d, zones: [...d.zones, { key: key("z"), name: "" }] }))}>
          + Dodaj strefę
        </Button>
        {err("zones") && <p className="text-sm text-danger">{err("zones")}</p>}
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="font-medium">Urządzenia</h3>
          <p className="text-sm text-ink-muted">
            Adapter <strong>wirtualny</strong> działa od razu (demonstracja bez sprzętu). <strong>Symulator / ESP32</strong> łączy się przez API tokenem, który pokażemy jeden raz po
            zapisie.
          </p>
        </div>
        {draft.devices.length === 0 && <p className="text-sm text-ink-muted">Brak urządzeń — mieszkańcy pokażą kod biletu obsłudze.</p>}
        <ul className="space-y-3">
          {draft.devices.map((dev) => {
            const upd = (p: Partial<DeviceDraft>) => setDraft((d) => ({ ...d, devices: d.devices.map((x) => (x.key === dev.key ? { ...x, ...p } : x)) }));
            const canSense = dev.kind === "LOCK" || dev.kind === "GATE";
            return (
              <li key={dev.key} className="grid grid-cols-1 gap-3 rounded-md border border-line p-3 sm:grid-cols-2">
                <TextField label="Nazwa" value={dev.name} onChange={(e) => upd({ name: e.target.value })} />
                <SelectField label="Strefa" value={dev.zoneKey} onChange={(e) => upd({ zoneKey: e.target.value })} options={draft.zones.map((z) => ({ value: z.key, label: z.name || "(bez nazwy)" }))} />
                <SelectField
                  label="Rodzaj"
                  value={dev.kind}
                  onChange={(e) => upd({ kind: e.target.value as DeviceDraft["kind"], doorSensor: false })}
                  options={Object.entries(DEVICE_KIND_LABEL).map(([value, label]) => ({ value, label }))}
                />
                <SelectField
                  label="Połączenie"
                  value={dev.adapter}
                  onChange={(e) => upd({ adapter: e.target.value as DeviceDraft["adapter"] })}
                  options={[
                    { value: "VIRTUAL", label: "Wirtualne (demonstracja)" },
                    { value: "HTTP_POLL", label: "Symulator / ESP32 (token)" },
                  ]}
                />
                <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
                  {canSense ? (
                    <Toggle checked={dev.doorSensor} onChange={(v) => upd({ doorSensor: v })} label="Czujnik stanu drzwi" hint="Tylko wtedy aplikacja może napisać „Drzwi otwarte”." />
                  ) : (
                    <span className="text-sm text-ink-muted">
                      {dev.kind === "SENSOR" ? "Anonimowy szacunek wejść — bez identyfikacji osób." : dev.kind === "LIGHT" ? "Sterowanie oświetleniem." : "Otwieranie bez czujnika stanu."}
                    </span>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => setDraft((d) => ({ ...d, devices: d.devices.filter((x) => x.key !== dev.key) }))}>
                    Usuń urządzenie
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setDraft((d) => ({ ...d, devices: [...d.devices, { key: key("d"), zoneKey: d.zones[0]?.key ?? "", name: `Zamek — ${zoneName(d.zones[0]?.key ?? "")}`, kind: "LOCK", adapter: "VIRTUAL", doorSensor: true }] }))}
        >
          + Dodaj urządzenie
        </Button>
        {err("devices") && <p className="text-sm text-danger">{err("devices")}</p>}
      </section>
    </div>
  );
}

function SportPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [custom, setCustom] = useState("");
  const all = [...new Set([...KNOWN_SPORTS, ...value])];
  const add = () => {
    const code = custom.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
    if (/^[A-Z][A-Z0-9_]{1,29}$/.test(code) && !value.includes(code)) onChange([...value, code]);
    setCustom("");
  };
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Dyscypliny</legend>
      <div className="flex flex-wrap gap-1.5">
        {all.map((s) => {
          const on = value.includes(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((x) => x !== s) : [...value, s])}
              className={cn("h-8 rounded-full border px-3 text-sm", on ? "border-brand bg-brand-soft font-medium text-brand-ink" : "border-line-strong text-ink-muted hover:bg-sunken")}
            >
              {SPORT_LABEL[s] ?? (s === "TENNIS" ? "Tenis" : s)}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2">
        <input
          aria-label="Nowa dyscyplina (kod)"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
          placeholder="Inna, np. CLIMBING"
          className="h-9 w-44 rounded-md border border-line-strong px-2 text-sm"
        />
        <Button variant="secondary" size="sm" onClick={add} disabled={!custom.trim()}>
          Dodaj
        </Button>
      </div>
    </fieldset>
  );
}

function ResourcesStep({ draft, setDraft, err }: { draft: FacilityDraft; setDraft: React.Dispatch<React.SetStateAction<FacilityDraft>>; err: ErrFn }) {
  const upd = (k: string, p: Partial<ResourceDraft>) => setDraft((d) => ({ ...d, resources: d.resources.map((r) => (r.key === k ? { ...r, ...p } : r)) }));
  return (
    <div className="space-y-4">
      <p className="text-[15px] text-ink-muted">
        Każdy zasób rezerwuje się niezależnie. <strong>Na wyłączność</strong> — jedna grupa zajmuje całość (boisko, sala). <strong>Na miejsca</strong> — wiele osób w jednym terminie do
        limitu (tor basenu, siłownia), cena za osobę.
      </p>
      <ul className="space-y-4">
        {draft.resources.map((r, i) => (
          <li key={r.key} className="space-y-4 rounded-lg border border-line p-4" data-testid="resource-draft">
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium">Zasób {i + 1}</p>
              <Button variant="ghost" size="sm" disabled={draft.resources.length <= 1} onClick={() => setDraft((d) => ({ ...d, resources: d.resources.filter((x) => x.key !== r.key) }))}>
                Usuń
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField label="Nazwa" value={r.name} onChange={(e) => upd(r.key, { name: e.target.value })} />
              <SelectField
                label="Sposób rezerwacji"
                value={r.mode}
                onChange={(e) => upd(r.key, { mode: e.target.value as ResourceDraft["mode"] })}
                options={[
                  { value: "EXCLUSIVE", label: "Na wyłączność (cała przestrzeń)" },
                  { value: "CAPACITY", label: "Na miejsca (wiele osób naraz)" },
                ]}
              />
              <TextField label={r.mode === "CAPACITY" ? "Miejsc w terminie" : "Maks. osób w grupie"} type="number" min={1} value={r.capacity} onChange={(e) => upd(r.key, { capacity: Number(e.target.value) })} />
              <SelectField
                label="Długość terminu"
                value={String(r.durationMinutes)}
                onChange={(e) => upd(r.key, { durationMinutes: Number(e.target.value) })}
                options={[30, 45, 60, 90, 120].map((m) => ({ value: String(m), label: formatDuration(m) }))}
              />
              <TextField
                label={r.mode === "CAPACITY" ? "Cena za osobę (zł)" : "Cena za termin (zł)"}
                type="number"
                min={0}
                step={1}
                value={r.priceZl}
                onChange={(e) => upd(r.key, { priceZl: Math.max(0, Number(e.target.value)) })}
                hint="0 = bezpłatnie"
              />
            </div>
            <SportPicker value={r.sports} onChange={(v) => upd(r.key, { sports: v })} />
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium">Bilet otwiera strefy</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                {draft.zones.map((z) => (
                  <label key={z.key} className="flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-brand"
                      checked={r.zoneKeys.includes(z.key)}
                      onChange={(e) => upd(r.key, { zoneKeys: e.target.checked ? [...r.zoneKeys, z.key] : r.zoneKeys.filter((k) => k !== z.key) })}
                    />
                    {z.name || "(bez nazwy)"}
                  </label>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ul>
      <Button
        variant="secondary"
        size="sm"
        onClick={() =>
          setDraft((d) => ({
            ...d,
            resources: [
              ...d.resources,
              { key: key("r"), name: "", mode: d.resources[0]?.mode ?? "EXCLUSIVE", capacity: Math.min(10, d.maxPeople), durationMinutes: 60, priceZl: 0, sports: [...(d.resources[0]?.sports ?? [])], zoneKeys: d.zones.map((z) => z.key) },
            ],
          }))
        }
      >
        + Dodaj zasób
      </Button>
      {err("resources") && <p className="text-sm text-danger">{err("resources")}</p>}
    </div>
  );
}

function WeekdayChips({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Dni tygodnia">
      {WEEKDAYS.map((w) => {
        const on = value.includes(w.value);
        return (
          <button
            key={w.value}
            type="button"
            aria-pressed={on}
            aria-label={w.label}
            onClick={() => onChange(on ? value.filter((x) => x !== w.value) : [...value, w.value].sort())}
            className={cn("size-9 rounded-md border text-sm", on ? "border-brand bg-brand text-white" : "border-line-strong text-ink-muted hover:bg-sunken")}
          >
            {w.short}
          </button>
        );
      })}
    </div>
  );
}

function HoursStep({
  draft,
  setDraft,
  err,
  range,
}: {
  draft: FacilityDraft;
  setDraft: React.Dispatch<React.SetStateAction<FacilityDraft>>;
  err: ErrFn;
  range: { from: string; to: string };
}) {
  const timeInput = (label: string, v: string, on: (v: string) => void) => (
    <label className="text-sm">
      <span className="sr-only">{label}</span>
      <input type="time" step={900} value={v} onChange={(e) => on(e.target.value)} aria-label={label} className="h-9 rounded-md border border-line-strong px-2 tabular" />
    </label>
  );
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div>
          <h3 className="font-medium">{draft.requiresStaff ? "Godziny udostępnienia (dyżur nadzoru)" : "Godziny udostępnienia mieszkańcom"}</h3>
          <p className="text-sm text-ink-muted">
            Okna MOSiR po lekcjach, tydzień po tygodniu — utworzymy je na {HORIZON_DAYS} dni ({formatYmd(range.from)} – {formatYmd(range.to)}). Terminy dzielone są od początku okna co długość
            terminu + przerwę.
          </p>
        </div>
        <ul className="space-y-2">
          {draft.windows.map((w) => (
            <li key={w.key} className="flex flex-wrap items-center gap-3 rounded-md border border-line p-2.5">
              <WeekdayChips value={w.weekdays} onChange={(v) => setDraft((d) => ({ ...d, windows: d.windows.map((x) => (x.key === w.key ? { ...x, weekdays: v } : x)) }))} />
              <span className="flex items-center gap-1.5">
                {timeInput("Od", w.from, (v) => setDraft((d) => ({ ...d, windows: d.windows.map((x) => (x.key === w.key ? { ...x, from: v } : x)) })))}–
                {timeInput("Do", w.to, (v) => setDraft((d) => ({ ...d, windows: d.windows.map((x) => (x.key === w.key ? { ...x, to: v } : x)) })))}
              </span>
              <Button variant="ghost" size="sm" disabled={draft.windows.length <= 1} onClick={() => setDraft((d) => ({ ...d, windows: d.windows.filter((x) => x.key !== w.key) }))}>
                Usuń
              </Button>
            </li>
          ))}
        </ul>
        <Button variant="secondary" size="sm" onClick={() => setDraft((d) => ({ ...d, windows: [...d.windows, { key: key("w"), weekdays: [6], from: "10:00", to: "14:00" }] }))}>
          + Dodaj okno
        </Button>
        {err("windows") && <p className="text-sm text-danger">{err("windows")}</p>}
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="font-medium">Okresy chronione szkoły</h3>
          <p className="text-sm text-ink-muted">
            Zajęcia szkoły w godzinach udostępnienia (np. SKS, zawody). Mają pierwszeństwo — w tym czasie mieszkańcy nie zarezerwują obiektu. Lekcje przed oknem MOSiR nie wymagają wpisu.
          </p>
        </div>
        {draft.protectedPeriods.length === 0 && <p className="text-sm text-ink-muted">Brak — całe okna są dostępne dla mieszkańców.</p>}
        <ul className="space-y-2">
          {draft.protectedPeriods.map((p) => {
            const upd = (x: Partial<typeof p>) => setDraft((d) => ({ ...d, protectedPeriods: d.protectedPeriods.map((y) => (y.key === p.key ? { ...y, ...x } : y)) }));
            return (
              <li key={p.key} className="flex flex-wrap items-center gap-3 rounded-md border border-layer-school/30 bg-layer-school-soft/50 p-2.5">
                <WeekdayChips value={p.weekdays} onChange={(v) => upd({ weekdays: v })} />
                <span className="flex items-center gap-1.5">
                  {timeInput("Od", p.from, (v) => upd({ from: v }))}–{timeInput("Do", p.to, (v) => upd({ to: v }))}
                </span>
                <input
                  aria-label="Powód"
                  value={p.reason}
                  onChange={(e) => upd({ reason: e.target.value })}
                  className="h-9 min-w-0 flex-1 rounded-md border border-line-strong bg-surface px-2 text-sm"
                  placeholder="Powód, np. SKS"
                />
                <Button variant="ghost" size="sm" onClick={() => setDraft((d) => ({ ...d, protectedPeriods: d.protectedPeriods.filter((x) => x.key !== p.key) }))}>
                  Usuń
                </Button>
              </li>
            );
          })}
        </ul>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setDraft((d) => ({ ...d, protectedPeriods: [...d.protectedPeriods, { key: key("p"), weekdays: [3], from: "16:00", to: "17:00", reason: "Zajęcia szkolne" }] }))}
        >
          + Dodaj okres chroniony
        </Button>
        {err("protectedPeriods") && <p className="text-sm text-danger">{err("protectedPeriods")}</p>}
      </section>
    </div>
  );
}

/* ---------------- zapis ---------------- */

type TaskState = "todo" | "running" | "done" | "error";
interface Task {
  id: string;
  label: string;
  state: TaskState;
  detail?: string;
}

function deviceCapabilities(d: DeviceDraft): ("UNLOCK" | "DOOR_SENSOR" | "COUNT" | "LIGHT")[] {
  if (d.kind === "SENSOR") return ["COUNT"];
  if (d.kind === "LIGHT") return ["LIGHT"];
  return d.doorSensor ? ["UNLOCK", "DOOR_SENSOR"] : ["UNLOCK"];
}

function* dates(from: string, to: string) {
  for (let d = from; d <= to; d = addDaysYmd(d, 1)) yield d;
}
const isoWeekday = (ymd: string) => ((new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

function SaveStep({
  draft,
  schools,
  range,
  errors,
  onCreated,
  setActivate,
}: {
  draft: FacilityDraft;
  schools: School[];
  range: { from: string; to: string };
  errors: Record<string, string>;
  onCreated?: (f: Facility) => void;
  setActivate: (v: boolean) => void;
}) {
  const school = schools.find((s) => s.id === draft.schoolId);
  const protectedCount = draft.protectedPeriods.reduce((n, p) => n + [...dates(range.from, range.to)].filter((d) => p.weekdays.includes(isoWeekday(d))).length, 0) * draft.resources.length;
  const [tasks, setTasks] = useState<Task[]>([]);
  const [running, setRunning] = useState(false);
  const [tokens, setTokens] = useState<{ name: string; token: string }[]>([]);
  const [created, setCreated] = useState<Facility | null>(null);
  // postęp zapisu — pozwala wznowić od kroku, który się nie powiódł, bez duplikowania danych
  const progress = useRef<{ facility?: Facility; resources: Record<string, string>; hours?: boolean; protectedDone: Set<string>; devices: Set<string>; activated?: boolean }>({
    resources: {},
    protectedDone: new Set(),
    devices: new Set(),
  });

  const plan: Task[] = [
    { id: "facility", label: `Obiekt i ${draft.zones.length} ${draft.zones.length === 1 ? "strefa" : "strefy/stref"} dostępu`, state: "todo" },
    { id: "resources", label: `Zasoby do rezerwacji: ${draft.resources.length}`, state: "todo" },
    { id: "hours", label: `Godziny udostępnienia (${formatYmd(range.from)} – ${formatYmd(range.to)})`, state: "todo" },
    ...(protectedCount ? [{ id: "protected", label: `Okresy chronione szkoły: ${protectedCount} blokad`, state: "todo" as TaskState }] : []),
    ...(draft.devices.length ? [{ id: "devices", label: `Urządzenia: ${draft.devices.length}`, state: "todo" as TaskState }] : []),
    ...(draft.activate ? [{ id: "activate", label: "Udostępnienie mieszkańcom", state: "todo" as TaskState }] : []),
  ];
  const shown = tasks.length ? tasks : plan;
  const hasErrors = Object.keys(errors).length > 0;

  async function run() {
    setRunning(true);
    setTasks(plan.map((t) => ({ ...t, state: tasks.find((x) => x.id === t.id)?.state === "done" ? "done" : "todo" })));
    const api = getApi().admin;
    const p = progress.current;
    const mark = (id: string, state: TaskState, detail?: string) => setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, state, detail } : t)));
    let current = "facility";
    try {
      if (!p.facility) {
        mark("facility", "running");
        p.facility = await api.createFacility({
          schoolId: draft.schoolId,
          name: draft.name.trim(),
          kind: draft.kind,
          addressLabel: draft.addressLabel.trim(),
          rules: { maxPeople: draft.maxPeople, requiresStaff: draft.requiresStaff, bufferMinutes: draft.bufferMinutes, bookingMode: draft.bookingMode },
          accessibility: { stepFreeAccess: draft.stepFreeAccess, accessibleToilet: draft.accessibleToilet },
          zones: draft.zones.map((z) => ({ name: z.name.trim() })),
          status: "DISABLED",
        });
      }
      mark("facility", "done", p.facility.id);
      const fid = p.facility.id;
      const zoneId = (k: string) => {
        const name = draft.zones.find((z) => z.key === k)?.name.trim();
        return p.facility!.zones.find((z) => z.name === name)?.id ?? "";
      };

      current = "resources";
      mark("resources", "running");
      for (const r of draft.resources) {
        if (p.resources[r.key]) continue;
        const res = await api.createResource(fid, {
          name: r.name.trim(),
          mode: r.mode,
          capacity: r.capacity,
          priceGrossGrosze: Math.round(r.priceZl * 100),
          durationMinutes: r.durationMinutes,
          requiredZoneIds: r.zoneKeys.map(zoneId).filter(Boolean),
          sports: r.sports,
        });
        p.resources[r.key] = res.id;
      }
      mark("resources", "done");

      current = "hours";
      if (!p.hours) {
        mark("hours", "running");
        const res = await api.setOpeningHours(fid, {
          from: range.from,
          to: range.to,
          weekly: draft.windows.map((w) => ({ weekdays: w.weekdays, from: w.from, to: w.to })),
          reason: draft.requiresStaff ? "Okno MOSiR — dyżur nadzoru" : "Okno MOSiR (po lekcjach)",
        });
        p.hours = true;
        mark("hours", "done", `${res.created} okien`);
      }

      if (protectedCount) {
        current = "protected";
        mark("protected", "running");
        for (const pp of draft.protectedPeriods)
          for (const day of dates(range.from, range.to)) {
            if (!pp.weekdays.includes(isoWeekday(day))) continue;
            const [fh, fm] = pp.from.split(":").map(Number);
            const [th, tm] = pp.to.split(":").map(Number);
            for (const r of draft.resources) {
              const k = `${pp.key}|${day}|${r.key}`;
              if (p.protectedDone.has(k)) continue;
              await getApi().createBlock({ resourceId: p.resources[r.key], type: "SCHOOL", reason: pp.reason.trim(), startAt: warsawToUtc(day, fh, fm), endAt: warsawToUtc(day, th, tm) });
              p.protectedDone.add(k);
            }
          }
        mark("protected", "done");
      }

      if (draft.devices.length) {
        current = "devices";
        mark("devices", "running");
        for (const d of draft.devices) {
          if (p.devices.has(d.key)) continue;
          const res = await api.createDevice(fid, { zoneId: zoneId(d.zoneKey), name: d.name.trim(), kind: d.kind, adapter: d.adapter, capabilities: deviceCapabilities(d) });
          p.devices.add(d.key);
          if (res.deviceToken) setTokens((t) => [...t, { name: d.name, token: res.deviceToken! }]);
        }
        mark("devices", "done");
      }

      if (draft.activate && !p.activated) {
        current = "activate";
        mark("activate", "running");
        p.facility = await api.updateFacility(fid, { status: "ACTIVE", statusReason: null });
        p.activated = true;
        mark("activate", "done");
      }
      await loadCatalog(true);
      setCreated(p.facility);
      onCreated?.(p.facility);
    } catch (e) {
      mark(current, "error", userMessage(e));
    } finally {
      setRunning(false);
    }
  }

  const failed = tasks.some((t) => t.state === "error");

  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-[15px] sm:grid-cols-[auto_1fr]">
        <dt className="text-ink-muted">Obiekt</dt>
        <dd>
          <span className="font-medium">{draft.name || "—"}</span> <Badge tone="brand">{FACILITY_KIND_LABEL[draft.kind]}</Badge>
        </dd>
        <dt className="text-ink-muted">Gospodarz</dt>
        <dd>{school?.name ?? "—"}</dd>
        <dt className="text-ink-muted">Zasady</dt>
        <dd>
          do {draft.maxPeople} os. · przerwa {draft.bufferMinutes} min · {draft.bookingMode === "GROUPS_ONLY" ? "tylko grupy" : "każdy mieszkaniec"}
          {draft.requiresStaff && " · wymagany nadzór"}
        </dd>
        <dt className="text-ink-muted">Zasoby</dt>
        <dd>
          <ul className="space-y-0.5">
            {draft.resources.map((r) => (
              <li key={r.key}>
                {r.name} — {r.mode === "CAPACITY" ? `${r.capacity} miejsc` : `na wyłączność, do ${r.capacity} os.`}, {formatDuration(r.durationMinutes)},{" "}
                {r.priceZl ? `${formatPrice(Math.round(r.priceZl * 100))}${r.mode === "CAPACITY" ? "/os." : ""}` : "bezpłatnie"}
              </li>
            ))}
          </ul>
        </dd>
        <dt className="text-ink-muted">Godziny</dt>
        <dd>
          {draft.windows.map((w) => `${w.weekdays.map((d) => WEEKDAYS[d - 1].short).join(", ")} ${w.from}–${w.to}`).join(" · ")}
          {draft.protectedPeriods.length > 0 && (
            <span className="block text-sm text-ink-muted">
              {BLOCK_TYPE_LABEL.SCHOOL}: {draft.protectedPeriods.map((p) => `${p.weekdays.map((d) => WEEKDAYS[d - 1].short).join(", ")} ${p.from}–${p.to} (${p.reason})`).join(" · ")}
            </span>
          )}
        </dd>
      </dl>

      <label className="flex items-start gap-2.5 text-[15px]">
        <input type="checkbox" className="mt-1 size-4 accent-brand" checked={draft.activate} disabled={running || !!created || !!progress.current.facility} onChange={(e) => setActivate(e.target.checked)} />
        <span>
          Udostępnij mieszkańcom od razu po zapisie
          <span className="block text-sm text-ink-muted">Obiekt powstaje jako wyłączony i jest aktywowany dopiero, gdy ma zasoby i godziny — nikt nie zobaczy niekompletnej konfiguracji.</span>
        </span>
      </label>

      <ol className="space-y-2" aria-label="Zapis konfiguracji" aria-live="polite">
        {shown.map((t) => (
          <li key={t.id} className="flex items-start gap-2.5 text-[15px]" data-testid={`task-${t.id}`} data-state={t.state}>
            <span
              aria-hidden="true"
              className={cn(
                "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-xs",
                t.state === "done" ? "bg-ok text-white" : t.state === "error" ? "bg-danger text-white" : t.state === "running" ? "animate-pulse bg-brand text-white" : "bg-sunken text-ink-subtle",
              )}
            >
              {t.state === "done" ? "✓" : t.state === "error" ? "!" : ""}
            </span>
            <span>
              {t.label}
              <span className="sr-only">
                {" "}
                — {t.state === "done" ? "gotowe" : t.state === "error" ? "błąd" : t.state === "running" ? "w toku" : "oczekuje"}
              </span>
              {t.detail && <span className={cn("block text-sm", t.state === "error" ? "text-danger" : "text-ink-muted")}>{t.detail}</span>}
            </span>
          </li>
        ))}
      </ol>

      {tokens.length > 0 && (
        <Notice tone="warn" title="Tokeny urządzeń — skopiuj teraz">
          <p>Token jest pokazywany tylko raz (w bazie przechowujemy wyłącznie skrót). Wpisz go w konfiguracji symulatora lub ESP32 — nie zapisuj w repozytorium.</p>
          <ul className="mt-2 space-y-1">
            {tokens.map((t) => (
              <li key={t.name}>
                {t.name}: <code className="select-all break-all rounded bg-surface px-1.5 py-0.5 font-mono text-xs">{t.token}</code>
              </li>
            ))}
          </ul>
        </Notice>
      )}

      {created ? (
        <Notice tone="ok" title={`Obiekt „${created.name}” jest skonfigurowany`}>
          <p>
            Status: {created.status === "ACTIVE" ? "dostępny dla mieszkańców" : "wyłączony"}. Zasoby, godziny i blokady szkoły zapisano w bazie — mieszkańcy widzą terminy w wyszukiwarce.
          </p>
          <div className="mt-2 flex flex-wrap gap-3">
            <Link href="/operator/schedule" className="font-medium text-brand underline">
              Zobacz harmonogram
            </Link>
            <Link href="/operator/facilities" className="font-medium text-brand underline">
              Lista obiektów
            </Link>
          </div>
        </Notice>
      ) : (
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <Button size="lg" onClick={run} loading={running} disabled={hasErrors} data-testid="wizard-save">
            {failed ? "Ponów od nieudanego kroku" : "Utwórz obiekt"}
          </Button>
          {hasErrors && <span className="text-sm text-danger">Uzupełnij wcześniejsze kroki: {Object.values(errors)[0]}</span>}
        </div>
      )}
    </div>
  );
}
