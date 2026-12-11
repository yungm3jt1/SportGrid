"use client";

import { useState, type FormEvent } from "react";
import { formatDateTime, newRequestId } from "@/lib/client";
import { useQuery } from "@/lib/client/hooks";
import { Button } from "../ui/Button";
import { Card, CardHeader } from "../ui/Card";
import { SelectField } from "../ui/Field";
import { EmptyState } from "../ui/States";
import { controlApi, type AutomationDto, type ControlOutput } from "./controlApi";
import { CommandStatusBadge, ErrorLine, NumInput, RunResultBadge, Toggle, TxtInput } from "./shared";

const TRIGGER: Record<string, string> = { SCHEDULE: "Harmonogram", RULE: "Reguła", MANUAL_TEST: "Uruchomienie testowe", CHECK_IN: "Check-in rezerwacji", BOOKING_END: "Koniec rezerwacji" };

function triggerText(a: AutomationDto) {
  if (a.kind === "BOOKING") return `Pod rezerwację: zapal przy check-inie, zgaś ${a.offAfterBookingMin ?? 5} min po końcu, gdy obiekt wolny`;
  return a.kind === "SCHEDULE" ? `Codziennie o ${a.timeOfDay}` : `Gdy włączone > ${a.onLongerThanMin} min`;
}

/** Historia wykonań — każde uruchomienie (także pominięte) to wiersz w AutomationRun w bazie. */
function RunsList({ automationId }: { automationId: string }) {
  const q = useQuery((signal) => controlApi.listRuns(automationId, 20, signal), [automationId], { pollMs: 2000 });
  if (q.loading) return <p className="text-sm text-ink-muted">Ładowanie historii…</p>;
  if (q.error) return <ErrorLine error={q.error} />;
  const items = q.data?.items ?? [];
  if (!items.length) return <p className="text-sm text-ink-muted">Reguła nie była jeszcze uruchamiana.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="text-left text-xs text-ink-muted">
          <tr>
            <th className="py-1 pr-3 font-medium">Czas</th>
            <th className="py-1 pr-3 font-medium">Wyzwalacz</th>
            <th className="py-1 pr-3 font-medium">Wynik</th>
            <th className="py-1 font-medium">Polecenie do ESP32</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {items.map((r) => (
            <tr key={r.id}>
              <td className="py-1.5 pr-3 tabular">{formatDateTime(r.firedAt)}</td>
              <td className="py-1.5 pr-3">{TRIGGER[r.trigger] ?? r.trigger}</td>
              <td className="py-1.5 pr-3" aria-live="polite">
                <RunResultBadge result={r.result} reason={r.reason} />
              </td>
              <td className="py-1.5">{r.command ? <CommandStatusBadge command={r.command} /> : <span className="text-ink-muted">brak (nie wysłano)</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AutomationRow({ a, onChanged }: { a: AutomationDto; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<"" | "toggle" | "run">("");
  const [error, setError] = useState<unknown>(null);
  const [runMsg, setRunMsg] = useState<string | null>(null);

  async function toggle(v: boolean) {
    setBusy("toggle");
    setError(null);
    try {
      await controlApi.updateAutomation(a.id, { enabled: v });
      onChanged();
    } catch (e) {
      setError(e);
    } finally {
      setBusy("");
    }
  }
  async function runNow() {
    setBusy("run");
    setError(null);
    setRunMsg(null);
    try {
      // requestId → slotKey "manual:<id>" — ponowienie tego samego kliknięcia nie tworzy drugiego uruchomienia
      const res = await controlApi.runAutomation(a.id, newRequestId());
      setRunMsg(res.run.result === "SKIPPED" ? `Pominięto — ${res.run.reason ?? ""}` : "Uruchomiono — wynik pojawi się po potwierdzeniu przez ESP32.");
      setOpen(true);
      onChanged();
    } catch (e) {
      setError(e);
    } finally {
      setBusy("");
    }
  }

  return (
    <li className="py-3" data-testid={`automation-${a.id}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <Toggle checked={a.enabled} disabled={busy === "toggle"} onChange={toggle} label={<span className="font-medium">{a.name}</span>} hint={a.kind === "BOOKING" ? `${triggerText(a)} · ${a.outputKey}` : `${triggerText(a)} → wyłącz ${a.outputKey}${a.requireNoBooking ? " · tylko bez aktywnej rezerwacji" : ""}`} />
          <p className="pl-6 text-xs text-ink-muted">
            Ostatnie wykonanie: {a.lastRun ? <>{formatDateTime(a.lastRun.firedAt)} <RunResultBadge result={a.lastRun.result} reason={a.lastRun.reason} /></> : "—"}
            {a.kind === "SCHEDULE" && a.nextRunAt && <> · Następne: {formatDateTime(a.nextRunAt)}</>}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 pl-6 sm:pl-0">
          <Button size="sm" variant="secondary" onClick={runNow} loading={busy === "run"}>
            Uruchom teraz (test)
          </Button>
          <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            Historia wykonań
          </Button>
        </div>
      </div>
      {runMsg && (
        <p role="status" aria-live="polite" className="mt-1 pl-6 text-sm text-ink-muted">
          {runMsg}
        </p>
      )}
      {error != null && <div className="mt-2"><ErrorLine error={error} /></div>}
      {open && <div className="mt-2 pl-6"><RunsList automationId={a.id} /></div>}
    </li>
  );
}

function CreateAutomation({ outputs, onCreated }: { outputs: ControlOutput[]; onCreated: () => void }) {
  const lights = outputs.filter((o) => o.kind === "LIGHT");
  const [outputId, setOutputId] = useState(lights[0]?.id ?? "");
  const [name, setName] = useState("Wyłącz światło");
  const [kind, setKindRaw] = useState<"SCHEDULE" | "RULE" | "BOOKING">("SCHEDULE");
  // domyślna nazwa podąża za wyzwalaczem, dopóki operator jej nie zmienił
  const setKind = (k: "SCHEDULE" | "RULE" | "BOOKING") => {
    setKindRaw(k);
    setName((n) => (n === "Wyłącz światło" || n === "Światło pod rezerwację" ? (k === "BOOKING" ? "Światło pod rezerwację" : "Wyłącz światło") : n));
  };
  const [offAfter, setOffAfter] = useState<number | "">(5);
  const [timeOfDay, setTime] = useState("22:00");
  const [onLonger, setOnLonger] = useState<number | "">(15);
  const [baseline, setBaseline] = useState<number | "">(60);
  const [noBooking, setNoBooking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [localErr, setLocalErr] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const v =
      !outputId ? "Brak wyjścia typu LIGHT." :
      name.trim().length < 2 ? "Podaj nazwę (min. 2 znaki)." :
      kind === "SCHEDULE" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(timeOfDay) ? "Godzina w formacie HH:MM." :
      kind === "RULE" && (onLonger === "" || onLonger < 1 || onLonger > 1440) ? "Czas 1–1440 min." :
      kind === "BOOKING" && (offAfter === "" || offAfter < 0 || offAfter > 240) ? "Opóźnienie 0–240 min." : null;
    setLocalErr(v);
    if (v) return;
    setBusy(true);
    try {
      await controlApi.createAutomation({
        outputId,
        name: name.trim(),
        kind,
        ...(kind === "SCHEDULE" ? { timeOfDay } : kind === "RULE" ? { onLongerThanMin: Number(onLonger) } : { offAfterBookingMin: Number(offAfter) }),
        requireNoBooking: noBooking,
        baselineOnMin: baseline === "" ? 60 : Number(baseline),
        enabled: true,
      });
      onCreated();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (!lights.length) return <p className="text-sm text-ink-muted">Automatyzacje dotyczą wyjść oświetlenia (LIGHT) — to urządzenie ich nie ma.</p>;
  return (
    <form onSubmit={submit} className="space-y-3 rounded-md border border-line p-3" aria-label="Nowa automatyzacja" noValidate>
      <p className="text-sm font-semibold">Nowa automatyzacja oświetlenia</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <TxtInput label="Nazwa" value={name} onChange={setName} className="col-span-2" />
        <SelectField label="Wyjście" value={outputId} onChange={(e) => setOutputId(e.target.value)} options={lights.map((o) => ({ value: o.id, label: `${o.label} (GPIO ${o.gpio})` }))} />
        <SelectField
          label="Wyzwalacz"
          value={kind}
          onChange={(e) => setKind(e.target.value as "SCHEDULE" | "RULE" | "BOOKING")}
          options={[
            { value: "BOOKING", label: "Pod rezerwację (check-in → zapal, koniec → zgaś)" },
            { value: "SCHEDULE", label: "Codziennie o godzinie" },
            { value: "RULE", label: "Gdy włączone dłużej niż" },
          ]}
        />
        {kind === "BOOKING" ? (
          <NumInput label="Zgaś po końcu rezerwacji [min]" value={offAfter} min={0} max={240} onChange={setOffAfter} />
        ) : kind === "SCHEDULE" ? (
          <label className="block text-xs text-ink-muted">
            Godzina (Europe/Warsaw, zegar serwera)
            <input type="time" className="mt-1 h-9 w-full rounded-md border border-line-strong bg-surface px-2 text-sm text-ink" value={timeOfDay} onChange={(e) => setTime(e.target.value)} />
          </label>
        ) : (
          <NumInput label="Włączone dłużej niż [min]" value={onLonger} min={1} max={1440} onChange={setOnLonger} />
        )}
        <NumInput label="Bazowy czas świecenia [min] (do szacunku)" value={baseline} min={1} max={1440} onChange={setBaseline} />
        {kind !== "BOOKING" && (
          <div className="col-span-2 flex items-end pb-1">
            <Toggle checked={noBooking} onChange={setNoBooking} label="Tylko bez aktywnej rezerwacji w strefie" />
          </div>
        )}
      </div>
      {kind === "BOOKING" && (
        <p className="text-xs text-ink-muted">
          Światło zapala się, gdy klient otworzy wejście biletem (check-in potwierdzony przez zamek) — no-show nie pali prądu. Gaśnie N min po końcu
          rezerwacji, tylko gdy obiekt jest wolny (brak trwającej ani zaczynającej się w ciągu 15 min rezerwacji w strefie).
        </p>
      )}
      {localErr && <p role="alert" className="text-sm text-danger">{localErr}</p>}
      <ErrorLine error={error} />
      <Button type="submit" size="sm" loading={busy}>
        Dodaj automatyzację
      </Button>
    </form>
  );
}

/** Automatyzacje wyłączania światła — wykonywane przez backend (tick co 5 s), każde wykonanie zapisane w bazie. */
export function AutomationsCard({ automations, outputs, serverNow, onChanged }: { automations: AutomationDto[]; outputs: ControlOutput[]; serverNow: string; onChanged: () => void }) {
  const [adding, setAdding] = useState(false);
  return (
    <Card>
      <CardHeader
        title="Automatyzacje"
        description={<span className="tabular">Czas serwera: {formatDateTime(serverNow)} (Europe/Warsaw) — według niego działają harmonogramy.</span>}
        action={
          <Button size="sm" variant="secondary" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
            {adding ? "Anuluj" : "Dodaj"}
          </Button>
        }
      />
      <div className="space-y-3 p-4">
        {adding && (
          <CreateAutomation
            outputs={outputs}
            onCreated={() => {
              setAdding(false);
              onChanged();
            }}
          />
        )}
        {automations.length === 0 ? (
          !adding && <EmptyState title="Brak automatyzacji" description="Dodaj np. „Światło pod rezerwację”, „Wyłącz światło codziennie o 22:00” lub „gdy włączone > 15 min”." />
        ) : (
          <ul className="divide-y divide-line">
            {automations.map((a) => (
              <AutomationRow key={a.id} a={a} onChanged={onChanged} />
            ))}
          </ul>
        )}
        <p className="text-xs text-ink-muted">Automatyzacja wysyła do ESP32 polecenie „Włącz”/„Wyłącz”. Wynik „Potwierdzone przez ESP32” pojawia się dopiero po ACK płytki; brak ACK = „Wygasło”.</p>
      </div>
    </Card>
  );
}
