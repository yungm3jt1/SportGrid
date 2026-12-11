"use client";

/**
 * Automatyzacje fizycznych ESP32 (G4) — DANE REALNE z /api/v1/control/automations (nie demo).
 * Wykonuje je backend (tick), każde wykonanie zapisuje w bazie; wynik „Potwierdzone przez ESP32”
 * pojawia się wyłącznie po ACK płytki (status z serwera — UI niczego nie zakłada z góry).
 * Edycja przez prawdziwe API: włącz/wyłącz, nazwa, godzina / próg minut, warunek rezerwacji, uruchomienie testowe.
 * Tworzenie nowej reguły zostaje w panelu urządzenia (wybór wyjścia LIGHT i GPIO).
 */
import { Fragment, useState, type FormEvent } from "react";
import { formatDateTime, newRequestId } from "@/lib/client";
import { useQuery } from "@/lib/client/hooks";
import { Btn, BtnLink, Chip, Field, Input, LnkLink, Select, TableScroll, Toggle, href, sx } from "@/components/control-ui";
import { controlApi, type AutomationDto, type AutomationRunDto, type ControlDeviceSummary, type ControlOutput, type RunResult } from "@/components/control/controlApi";
import { apiErrorText, commandStatusText, reasonText } from "@/components/control/shared";
import { plural } from "@/lib/demo/control/format";

const POLL_MS = 5000;

/** Wynik wykonania → [kolor kropki, etykieta] (wartości serwera, bez optymizmu). */
const RUN: Record<RunResult, [string, string]> = {
  PENDING: ["#7AA2F7", "W toku — czeka na ESP32"],
  ACKED: ["#46C28E", "Potwierdzone przez ESP32"],
  FAILED: ["#F06363", "Błąd"],
  EXPIRED: ["#F06363", "Wygasło — brak potwierdzenia"],
  SKIPPED: ["#8A8A93", "Pominięto"],
};
const TRIGGER: Record<string, string> = { SCHEDULE: "Harmonogram", RULE: "Reguła", MANUAL_TEST: "Uruchomienie testowe", CHECK_IN: "Check-in rezerwacji", BOOKING_END: "Koniec rezerwacji" };

function triggerText(a: AutomationDto): string {
  if (a.kind === "BOOKING") return `Check-in rezerwacji → zapal; ${a.offAfterBookingMin ?? 5} min po końcu, gdy obiekt wolny → zgaś`;
  return a.kind === "SCHEDULE" ? `Codziennie o ${a.timeOfDay ?? "—"}` : `Gdy włączone dłużej niż ${a.onLongerThanMin ?? "—"} min`;
}

function RunLabel({ run }: { run: AutomationRunDto }) {
  const [c, l] = RUN[run.result];
  return (
    <span className="row" style={sx("gap:6px;white-space:normal")}>
      <span className="dot" aria-hidden="true" style={{ background: c }} />
      <span>
        {l}
        {run.reason ? <span className="dim">{": " + reasonText(run.reason)}</span> : null}
      </span>
    </span>
  );
}

function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" style={sx("border:1px solid rgba(240,99,99,.35);border-radius:6px;padding:8px 10px;font-size:12.5px;color:#F58A8A;white-space:normal")}>
      {apiErrorText(error)}
    </p>
  );
}

/** Plakietka źródła: fizyczna płytka vs emulator testowy (emulator nigdy nie udaje płytki). */
function HwChip({ fw }: { fw: string | null | undefined }) {
  return fw?.startsWith("emu-") ? <Chip css="color:#F0B45C;border-color:rgba(232,163,61,.35)">EMULATOR</Chip> : <Chip css="color:#9DB8F5;border-color:rgba(122,162,247,.45)">Fizyczne ESP32</Chip>;
}

/** Historia wykonań jednej reguły (GET /control/automations/:id/runs, odświeżanie 2 s). */
function Runs({ id }: { id: string }) {
  const q = useQuery((signal) => controlApi.listRuns(id, 10, signal), [id], { pollMs: 2000 });
  if (q.loading) return <span className="dim">Ładowanie historii…</span>;
  if (q.error) return <ErrorBox error={q.error} />;
  const items = q.data?.items ?? [];
  if (!items.length) return <span className="dim">Reguła nie była jeszcze uruchamiana</span>;
  return (
    <ol style={{ listStyle: "none", margin: 0, padding: 0 }} aria-label="Historia wykonań">
      {items.map((r) => (
        <li key={r.id} style={sx("padding:7px 0;border-bottom:1px solid #1A1A1E;display:flex;gap:12px;flex-wrap:wrap;align-items:flex-start;font-size:12px")}>
          <span className="mono dim" style={sx("font-size:11px;min-width:120px")}>
            {formatDateTime(r.firedAt)}
          </span>
          <span className="mut" style={sx("min-width:130px")}>
            {TRIGGER[r.trigger] ?? r.trigger}
          </span>
          <span aria-live="polite" style={sx("flex:1;min-width:180px")}>
            <RunLabel run={r} />
          </span>
          <span className="dim" style={sx("white-space:normal")}>
            {r.command ? "Polecenie: " + commandStatusText(r.command) : "Polecenie: nie wysłano"}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Formularz edycji (PATCH /control/automations/:id). */
function EditForm({ a, onDone }: { a: AutomationDto; onDone: (changed: boolean) => void }) {
  const [name, setName] = useState(a.name);
  const [time, setTime] = useState(a.timeOfDay ?? "22:00");
  const [mins, setMins] = useState(String(a.kind === "BOOKING" ? (a.offAfterBookingMin ?? 5) : (a.onLongerThanMin ?? 15)));
  const [baseline, setBaseline] = useState(String(a.baselineOnMin));
  const [noBooking, setNoBooking] = useState(a.requireNoBooking);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [local, setLocal] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const m = Number(mins);
    const b = Number(baseline);
    const v =
      name.trim().length < 2
        ? "Podaj nazwę (min. 2 znaki)."
        : a.kind === "SCHEDULE" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
          ? "Godzina w formacie GG:MM."
          : a.kind === "RULE" && !(Number.isInteger(m) && m >= 1 && m <= 1440)
            ? "Próg: liczba całkowita 1–1440 min."
            : a.kind === "BOOKING" && !(Number.isInteger(m) && m >= 0 && m <= 240)
              ? "Opóźnienie: liczba całkowita 0–240 min."
            : !(Number.isInteger(b) && b >= 1 && b <= 1440)
              ? "Bazowy czas świecenia: 1–1440 min."
              : null;
    setLocal(v);
    if (v) return;
    setBusy(true);
    try {
      await controlApi.updateAutomation(a.id, {
        name: name.trim(),
        ...(a.kind === "SCHEDULE" ? { timeOfDay: time } : a.kind === "RULE" ? { onLongerThanMin: m } : { offAfterBookingMin: m }),
        ...(a.kind === "BOOKING" ? {} : { requireNoBooking: noBooking }),
        baselineOnMin: b,
      });
      onDone(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate aria-label={"Edycja automatyzacji " + a.name} style={sx("display:flex;flex-direction:column;gap:12px")}>
      <div className="g2">
        <Field label="Nazwa reguły">{({ id }) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        {a.kind === "SCHEDULE" ? (
          <Field label="Godzina (Europe/Warsaw, zegar serwera)">{({ id }) => <Input id={id} type="time" className="mono" value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
        ) : a.kind === "BOOKING" ? (
          <Field label="Zgaś po końcu rezerwacji, min">{({ id }) => <Input id={id} inputMode="numeric" className="mono" value={mins} onChange={(e) => setMins(e.target.value)} />}</Field>
        ) : (
          <Field label="Włączone dłużej niż, min">{({ id }) => <Input id={id} inputMode="numeric" className="mono" value={mins} onChange={(e) => setMins(e.target.value)} />}</Field>
        )}
        <Field label="Bazowy czas świecenia, min (do szacunku)">{({ id }) => <Input id={id} inputMode="numeric" className="mono" value={baseline} onChange={(e) => setBaseline(e.target.value)} />}</Field>
      </div>
      <div className="row" style={sx("gap:10px")}>
        <Toggle on={noBooking} onChange={setNoBooking} label="Tylko bez aktywnej rezerwacji w strefie" />
        <span style={sx("font-size:12.5px")}>Tylko bez aktywnej rezerwacji w strefie</span>
      </div>
      {local && (
        <p role="alert" style={sx("font-size:12px;color:#F58A8A")}>
          {local}
        </p>
      )}
      <ErrorBox error={error} />
      <div className="row" style={sx("gap:8px")}>
        <Btn type="submit" variant="primary" size="sm" disabled={busy}>
          {busy ? "Zapisywanie…" : "Zapisz zmiany"}
        </Btn>
        <Btn variant="ghost" size="sm" onClick={() => onDone(false)}>
          Anuluj
        </Btn>
      </div>
    </form>
  );
}

function Row({ a, dev, serverNow, onChanged, inDevice }: { a: AutomationDto; dev?: ControlDeviceSummary; serverNow: string; onChanged: () => void; inDevice?: boolean }) {
  const [panel, setPanel] = useState<"" | "edit" | "runs">("");
  const [busy, setBusy] = useState<"" | "toggle" | "run">("");
  const [error, setError] = useState<unknown>(null);
  const [msg, setMsg] = useState("");

  async function toggle(v: boolean) {
    setBusy("toggle");
    setError(null);
    try {
      await controlApi.updateAutomation(a.id, { enabled: v });
      setMsg(v ? "Reguła włączona" : "Reguła wyłączona");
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
    setMsg("");
    try {
      // requestId → slotKey „manual:<id>” — ponowienie kliknięcia nie tworzy drugiego uruchomienia
      const res = await controlApi.runAutomation(a.id, newRequestId());
      setMsg(res.run.result === "SKIPPED" ? "Pominięto — " + reasonText(res.run.reason) : "Uruchomiono — wynik pojawi się po potwierdzeniu przez ESP32.");
      setPanel("runs");
      onChanged();
    } catch (e) {
      setError(e);
    } finally {
      setBusy("");
    }
  }

  const devName = dev?.device.name ?? a.deviceId;
  return (
    <Fragment>
      <tr data-testid={inDevice ? `automation-${a.id}` : `real-automation-${a.id}`}>
        <td>
          <Toggle on={a.enabled} disabled={busy === "toggle"} onChange={toggle} label={"Włącz lub wyłącz: " + a.name} />
        </td>
        <th scope="row" style={sx("text-align:left;font-weight:500;padding:8px 12px;border-bottom:1px solid #1A1A1E;white-space:normal")}>
          <div style={sx("display:flex;flex-direction:column;gap:3px")}>
            <span style={sx("color:#EDEDEF;font-size:12.5px")}>{a.name}</span>
            <span className="row" style={sx("gap:6px;flex-wrap:wrap;font-size:11.5px;color:#8A8A93;font-weight:400")}>
              <HwChip fw={dev?.firmwareVersion} />
              <LnkLink href={href.device(a.deviceId)} style={{ fontSize: 11.5 }}>
                {devName}
              </LnkLink>
              <span className="mono">· {a.outputKey}</span>
            </span>
          </div>
        </th>
        <td className="mut" style={sx("white-space:normal")}>
          {a.kind === "BOOKING" ? triggerText(a) : <>{triggerText(a)} → wyłącz</>}
          {a.requireNoBooking && a.kind !== "BOOKING" ? <span className="dim"> · tylko bez rezerwacji</span> : null}
        </td>
        <td style={sx("white-space:normal;font-size:12px")} aria-live="polite">
          {a.lastRun ? (
            <span style={sx("display:flex;flex-direction:column;gap:2px")}>
              <span className="mono dim" style={sx("font-size:11px")}>
                {formatDateTime(a.lastRun.firedAt)}
              </span>
              <RunLabel run={a.lastRun} />
            </span>
          ) : (
            <span className="dim">nigdy</span>
          )}
        </td>
        <td className="mono dim" style={sx("font-size:12px")}>
          {a.kind === "SCHEDULE" && a.nextRunAt ? formatDateTime(a.nextRunAt) : "—"}
        </td>
        <td>
          <div className="row" style={sx("gap:6px")}>
            <Btn size="sm" onClick={runNow} disabled={busy === "run"} title="Wysyła prawdziwe polecenie „Wyłącz” do ESP32">
              {busy === "run" ? "Uruchamianie…" : "Uruchom teraz (test)"}
            </Btn>
            <Btn size="sm" variant="ghost" aria-expanded={panel === "edit"} onClick={() => setPanel((p) => (p === "edit" ? "" : "edit"))}>
              Edytuj
            </Btn>
            <Btn size="sm" variant="ghost" aria-expanded={panel === "runs"} onClick={() => setPanel((p) => (p === "runs" ? "" : "runs"))}>
              Historia
            </Btn>
          </div>
        </td>
      </tr>
      {(panel || error || msg) && (
        <tr>
          <td colSpan={6} style={sx("white-space:normal;background:#0D0D0F;padding:12px 14px")}>
            <div style={sx("display:flex;flex-direction:column;gap:10px")}>
              {msg && (
                <p role="status" aria-live="polite" className="mut" style={sx("font-size:12.5px")}>
                  {msg}
                </p>
              )}
              <ErrorBox error={error} />
              {panel === "edit" && (
                <EditForm
                  a={a}
                  onDone={(changed) => {
                    setPanel("");
                    if (changed) {
                      setMsg("Zapisano zmiany reguły");
                      onChanged();
                    }
                  }}
                />
              )}
              {panel === "runs" && (
                <div style={sx("display:flex;flex-direction:column;gap:6px")}>
                  <span className="lbl">Historia wykonań</span>
                  <span className="dim" style={sx("font-size:11.5px")}>
                    Czas serwera: {formatDateTime(serverNow)} (Europe/Warsaw)
                  </span>
                  <Runs id={a.id} />
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  );
}

type Kind = "SCHEDULE" | "RULE" | "BOOKING";
const DEFAULT_NAME: Record<Kind, string> = { SCHEDULE: "Wyłącz światło", RULE: "Wyłącz światło", BOOKING: "Światło pod rezerwację" };

/** Nowa automatyzacja oświetlenia (POST /control/automations) — komponenty CONTROL, wyjścia LIGHT tego urządzenia. */
function CreateForm({ outputs, onCreated }: { outputs: ControlOutput[]; onCreated: () => void }) {
  const lights = outputs.filter((o) => o.kind === "LIGHT");
  const [outputId, setOutputId] = useState(lights[0]?.id ?? "");
  const [kind, setKind] = useState<Kind>("SCHEDULE");
  const [name, setName] = useState(DEFAULT_NAME.SCHEDULE);
  const [time, setTime] = useState("22:00");
  const [mins, setMins] = useState("15");
  const [offAfter, setOffAfter] = useState("5");
  const [baseline, setBaseline] = useState("60");
  const [noBooking, setNoBooking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [local, setLocal] = useState<string | null>(null);

  function pickKind(k: Kind) {
    setKind(k);
    // domyślna nazwa podąża za wyzwalaczem, dopóki operator jej nie zmienił
    setName((n) => (Object.values(DEFAULT_NAME).includes(n) ? DEFAULT_NAME[k] : n));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const m = Number(mins);
    const off = Number(offAfter);
    const b = Number(baseline);
    const v = !outputId
      ? "Brak wyjścia typu LIGHT."
      : name.trim().length < 2
        ? "Podaj nazwę (min. 2 znaki)."
        : kind === "SCHEDULE" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
          ? "Godzina w formacie GG:MM."
          : kind === "RULE" && !(Number.isInteger(m) && m >= 1 && m <= 1440)
            ? "Próg: liczba całkowita 1–1440 min."
            : kind === "BOOKING" && !(Number.isInteger(off) && off >= 0 && off <= 240)
              ? "Opóźnienie: liczba całkowita 0–240 min."
              : !(Number.isInteger(b) && b >= 1 && b <= 1440)
                ? "Bazowy czas świecenia: 1–1440 min."
                : null;
    setLocal(v);
    if (v) return;
    setBusy(true);
    try {
      await controlApi.createAutomation({
        outputId,
        name: name.trim(),
        kind,
        ...(kind === "SCHEDULE" ? { timeOfDay: time } : kind === "RULE" ? { onLongerThanMin: m } : { offAfterBookingMin: off }),
        ...(kind === "BOOKING" ? {} : { requireNoBooking: noBooking }),
        baselineOnMin: b,
        enabled: true,
      });
      onCreated();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (!lights.length) {
    return (
      <p className="mut" style={sx("padding:14px;font-size:12.5px")}>
        Automatyzacje dotyczą wyjść oświetlenia (LIGHT) — to urządzenie ich nie ma.
      </p>
    );
  }
  return (
    <form onSubmit={submit} noValidate aria-label="Nowa automatyzacja" style={sx("display:flex;flex-direction:column;gap:12px;padding:14px;border-bottom:1px solid #1A1A1E;background:#0D0D0F")}>
      <span className="lbl">Nowa automatyzacja oświetlenia</span>
      <div className="g2">
        <Field label="Nazwa">{({ id }) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Wyjście">
          {({ id }) => (
            <Select id={id} value={outputId} onChange={(e) => setOutputId(e.target.value)}>
              {lights.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label} (GPIO {o.gpio})
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Wyzwalacz">
          {({ id }) => (
            <Select id={id} value={kind} onChange={(e) => pickKind(e.target.value as Kind)}>
              <option value="BOOKING">Pod rezerwację (check-in → zapal, koniec → zgaś)</option>
              <option value="SCHEDULE">Codziennie o godzinie</option>
              <option value="RULE">Gdy włączone dłużej niż</option>
            </Select>
          )}
        </Field>
        {kind === "BOOKING" ? (
          <Field label="Zgaś po końcu rezerwacji, min">{({ id }) => <Input id={id} inputMode="numeric" className="mono" value={offAfter} onChange={(e) => setOffAfter(e.target.value)} />}</Field>
        ) : kind === "SCHEDULE" ? (
          <Field label="Godzina (Europe/Warsaw, zegar serwera)">{({ id }) => <Input id={id} type="time" className="mono" value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
        ) : (
          <Field label="Włączone dłużej niż, min">{({ id }) => <Input id={id} inputMode="numeric" className="mono" value={mins} onChange={(e) => setMins(e.target.value)} />}</Field>
        )}
        <Field label="Bazowy czas świecenia, min (do szacunku)">{({ id }) => <Input id={id} inputMode="numeric" className="mono" value={baseline} onChange={(e) => setBaseline(e.target.value)} />}</Field>
      </div>
      {kind === "BOOKING" ? (
        <p className="mut" style={sx("font-size:12px;white-space:normal")}>
          Światło zapala się, gdy klient otworzy wejście biletem (check-in potwierdzony przez zamek) — no-show nie pali prądu. Gaśnie po podanym czasie od końca rezerwacji, tylko gdy obiekt jest wolny (brak
          trwającej ani zaczynającej się w ciągu 15 min rezerwacji w strefie).
        </p>
      ) : (
        <div className="row" style={sx("gap:10px")}>
          <Toggle on={noBooking} onChange={setNoBooking} label="Tylko bez aktywnej rezerwacji w strefie" />
          <span style={sx("font-size:12.5px")}>Tylko bez aktywnej rezerwacji w strefie</span>
        </div>
      )}
      {local && (
        <p role="alert" style={sx("font-size:12px;color:#F58A8A")}>
          {local}
        </p>
      )}
      <ErrorBox error={error} />
      <div className="row">
        <Btn type="submit" variant="primary" size="sm" disabled={busy}>
          {busy ? "Dodawanie…" : "Dodaj automatyzację"}
        </Btn>
      </div>
    </form>
  );
}

/**
 * Sekcja Automatyzacji: realne reguły wszystkich zarejestrowanych ESP32 (ekran Automatyzacje)
 * albo jednego urządzenia z formularzem dodawania (szczegóły urządzenia — `deviceId` + `outputs`).
 */
export function RealAutomations({ deviceId, outputs, onChanged }: { deviceId?: string; outputs?: ControlOutput[]; onChanged?: () => void } = {}) {
  const [adding, setAdding] = useState(false);
  // deviceId „” jest pomijany w zapytaniu → GET /control/automations zwraca reguły wszystkich urządzeń
  const q = useQuery(
    async (signal) => {
      const [devs, autos] = await Promise.all([controlApi.listDevices(undefined, signal), controlApi.listAutomations(deviceId ?? "", signal)]);
      return { devs: devs.items, autos: autos.items, serverNow: autos.serverNow };
    },
    [deviceId],
    { pollMs: POLL_MS },
  );
  const changed = () => {
    void q.refetch();
    onChanged?.();
  };
  const devById = new Map((q.data?.devs ?? []).map((d) => [d.device.id, d]));
  const autos = q.data?.autos ?? [];
  const on = autos.filter((a) => a.enabled).length;

  return (
    <section className="card" aria-labelledby="sgc-au-real" data-testid="real-automations">
      <div className="ch">
        <div style={sx("display:flex;flex-direction:column;gap:1px;min-width:0")}>
          <div className="row" style={sx("gap:10px;flex-wrap:wrap")}>
            <h2 className="ct" id="sgc-au-real" style={{ margin: 0 }}>
              {deviceId ? "Automatyzacje" : "Automatyzacje fizycznych ESP32"}
            </h2>
            <span className="tag tm">Dane z systemu</span>
            {q.data && (
              <span className="cnt">
                {on} {plural(on, ["aktywna", "aktywne", "aktywnych"])} z {autos.length}
              </span>
            )}
          </div>
          <span className="dim" style={sx("font-size:11.5px;white-space:normal")}>
            Wykonuje je serwer według czasu Europe/Warsaw; wynik „Potwierdzone przez ESP32” dopiero po ACK płytki. Odświeżanie co {POLL_MS / 1000} s.
          </span>
        </div>
        {deviceId ? (
          <Btn size="sm" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
            {adding ? "Anuluj" : "Dodaj"}
          </Btn>
        ) : (
          <BtnLink size="sm" href={href.devices()}>
            Urządzenia ESP32
          </BtnLink>
        )}
      </div>
      {deviceId && adding && (
        <CreateForm
          outputs={outputs ?? []}
          onCreated={() => {
            setAdding(false);
            changed();
          }}
        />
      )}
      {q.loading ? (
        <div role="status" style={sx("padding:14px;color:#8A8A93;font-size:12.5px")}>
          Ładowanie automatyzacji ESP32…
        </div>
      ) : q.error ? (
        <div style={sx("padding:14px;display:flex;flex-direction:column;gap:8px;align-items:flex-start")}>
          <ErrorBox error={q.error} />
          <Btn size="sm" onClick={() => void q.refetch()}>
            Spróbuj ponownie
          </Btn>
        </div>
      ) : autos.length === 0 && deviceId ? (
        <div style={sx("padding:14px;color:#8A8A93;font-size:12.5px;white-space:normal")}>
          Brak automatyzacji. Dodaj np. „Światło pod rezerwację”, „Wyłącz światło o 22:00” lub „gdy włączone &gt; 15 min”.
        </div>
      ) : autos.length === 0 ? (
        <div style={sx("padding:14px;color:#8A8A93;font-size:12.5px;white-space:normal")}>
          Brak automatyzacji na fizycznych ESP32. Dodaj regułę (np. „Wyłącz światło o 22:00”) w panelu urządzenia —{" "}
          {devById.size ? (
            <LnkLink href={href.devices()}>wybierz urządzenie</LnkLink>
          ) : (
            <LnkLink href={href.registerEsp32()}>zarejestruj ESP32</LnkLink>
          )}
          .
        </div>
      ) : (
        <TableScroll minWidth={980} caption="Automatyzacje fizycznych ESP32">
          <thead>
            <tr>
              <th scope="col" style={{ width: "6%" }}>
                Stan
              </th>
              <th scope="col" style={{ width: "26%" }}>
                Reguła
              </th>
              <th scope="col" style={{ width: "20%" }}>
                Wyzwalacz
              </th>
              <th scope="col" style={{ width: "20%" }}>
                Ostatnie wykonanie
              </th>
              <th scope="col" style={{ width: "12%" }}>
                Następne
              </th>
              <th scope="col" style={{ width: "16%" }}>
                Akcje
              </th>
            </tr>
          </thead>
          <tbody>
            {autos.map((a) => (
              <Row key={a.id} a={a} dev={devById.get(a.deviceId)} serverNow={q.data!.serverNow} onChanged={changed} inDevice={Boolean(deviceId)} />
            ))}
          </tbody>
        </TableScroll>
      )}
    </section>
  );
}
