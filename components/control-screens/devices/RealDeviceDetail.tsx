"use client";

/**
 * Szczegóły FIZYCZNEGO sterownika ESP32 (GET /api/v1/control/devices/:id) w układzie ekranu „Urządzenie” CONTROL.
 * Zasady:
 *  - łączność i heartbeat wyłącznie z serwera (czas liczony względem zegara serwera);
 *  - statusy poleceń wyłącznie z serwera: REQUESTED → DELIVERED → ACKED / FAILED / EXPIRED — nigdy sukces przed ACK;
 *  - „stan wyjścia GPIO zgłoszony przez ESP32” ≠ „stan zweryfikowany czujnikiem” (osobne pola);
 *  - automatyzacje i konfiguracja GPIO: dotychczasowe komponenty (Legacy), szacunek energii z /control/energy.
 * Testidy e2e (esp32.spec): connectivity, offline-box, output-<key>, reported-<key>, verified-<key>, cmd-status-<key>, cmd-failure-<key>, energy-total-cost.
 */
import { useCallback, useEffect, useState } from "react";
import { formatDateTime, isApiError, type Facility } from "@/lib/client";
import { useQuery } from "@/lib/client/hooks";
import { AutomationsCard } from "@/components/control/AutomationsCard";
import { DeviceConfigCard } from "@/components/control/DeviceConfigCard";
import { controlApi, isTerminal, type ControlCommand, type ControlDeviceDetail, type ControlOutput } from "@/components/control/controlApi";
import { ago, apiErrorText, commandStatusText, reasonText, reportedLabel, timeSec } from "@/components/control/shared";
import { useOutputCommand } from "@/components/control/useOutputCommand";
import { Btn, Card, CardHead, Dot, Empty, Field, Input, Legacy, LnkLink, RowTh, TableScroll, href, sx } from "@/components/control-ui";
import { N, NBSP, ZL } from "@/lib/demo/control/format";
import { Esp32KindTag, onlineDot, reportedColor } from "./RealEsp32Card";
import { FailBox, NoControl, PHASE_BOX, StateBox, Stepper, TwoCol, type StepView } from "./parts";

export function RealDeviceDetail({ deviceId, facilities }: { deviceId: string; facilities: Facility[] }) {
  const [busyPoll, setBusyPoll] = useState(false);
  // polling 1 s, gdy polecenie jest w toku, inaczej 2 s — łączność „na żywo”, sukces dopiero po ACK z serwera
  const q = useQuery((signal) => controlApi.getDevice(deviceId, signal), [deviceId], { pollMs: busyPoll ? 1000 : 2000 });
  const d = q.data;
  useEffect(() => {
    if (d) setBusyPoll(d.pendingCommands.length > 0 || d.outputs.some((o) => o.activeCommand));
  }, [d]);
  const refetch = q.refetch;
  const onChanged = useCallback(() => void refetch(), [refetch]);

  if (q.loading)
    return (
      <div role="status" className="card" style={sx("padding:14px;color:#8A8A93;font-size:12.5px")}>
        Ładowanie urządzenia…
      </div>
    );
  if (q.error && !d) {
    const nf = isApiError(q.error) && q.error.status === 404;
    return (
      <div style={sx("display:flex;flex-direction:column;gap:16px")}>
        <LnkLink href={href.devices()}>← Urządzenia</LnkLink>
        <div role="alert" className="card" style={sx("padding:14px;display:flex;flex-direction:column;gap:10px;align-items:flex-start")}>
          <span className="ct">{nf ? "Nie znaleziono urządzenia" : "Nie udało się pobrać urządzenia"}</span>
          <span className="mut" style={{ fontSize: 12.5 }}>
            {nf ? `Brak urządzenia demonstracyjnego ani sterownika ESP32 o identyfikatorze ${deviceId}.` : apiErrorText(q.error)}
          </span>
          {!nf && <Btn onClick={() => void q.refetch()}>Ponów</Btn>}
        </div>
      </div>
    );
  }
  if (!d) return null;
  const now = Date.parse(d.serverNow);
  const online = d.device.online;
  const cfgOk = !!d.configVersion && d.configVersion === d.expectedConfigVersion;

  return (
    <div style={sx("display:flex;flex-direction:column;gap:16px")}>
      <nav aria-label="Okruszki" className="row" style={{ gap: 14, flexWrap: "wrap" }}>
        <LnkLink href={href.devices()}>← Urządzenia</LnkLink>
        <LnkLink href={href.facility(d.device.facilityId, "overview")}>{d.facilityName}</LnkLink>
      </nav>
      <div className="row" style={sx("justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px")}>
        <div style={sx("display:flex;flex-direction:column;gap:6px;min-width:0")}>
          <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
            <h1 className="ttl">{d.device.name ?? d.device.id}</h1>
            <span className="mono dim">{d.device.id}</span>
            <Esp32KindTag firmwareVersion={d.firmwareVersion} />
          </div>
          <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
            <span className="chip" data-testid="connectivity" role="status" aria-live="polite" style={{ whiteSpace: "normal", height: "auto", minHeight: 20 }}>
              <Dot css={onlineDot(online)} />
              {online ? "Online" : "Offline"} · heartbeat {ago(d.lastHeartbeatAt, now)}
            </span>
            <span className="chip">
              {d.facilityName} · {d.zoneName}
            </span>
            <span className="chip">Oświetlenie i dostęp</span>
            <span className="chip">HTTP poll{d.protocolVersion ? ` · protokół v${d.protocolVersion}` : ""}</span>
            <span className="chip">Bramka ESP32 (fizyczna)</span>
          </div>
        </div>
        <span className="chip" style={sx("height:26px;color:#6FD3A6;border-color:rgba(70,194,142,.35)")}>
          Sterowanie przez serwer, potwierdzenie ACK z płytki
        </span>
      </div>

      {q.error != null && (
        <p role="alert" style={sx("border:1px solid rgba(232,163,61,.35);border-radius:6px;padding:8px 10px;font-size:12.5px;color:#F0B45C")}>
          Nie udało się odświeżyć danych — pokazuję ostatni znany stan z {timeSec(d.serverNow)}.
        </p>
      )}
      {!online && (
        <div role="alert" data-testid="offline-box" style={sx("display:flex;gap:10px;align-items:flex-start;border:1px solid rgba(240,99,99,.4);border-radius:8px;padding:12px 14px;background:rgba(240,99,99,.06)")}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F58A8A" strokeWidth="1.7" strokeLinecap="round" style={sx("flex:none;margin-top:2px")} aria-hidden="true">
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          <div style={sx("display:flex;flex-direction:column;gap:3px;font-size:12.5px")}>
            <span style={{ color: "#F58A8A", fontWeight: 600 }}>
              Brak komunikacji od {d.device.lastSeenAt ? formatDateTime(d.device.lastSeenAt) : "rejestracji"} — rzeczywisty stan wyjść nieznany
            </span>
            <span style={{ color: "#C9C9CF" }}>Pokazane stany to ostatnio zgłoszone przez ESP32. Serwo jest zablokowane; polecenie LED wygaśnie, jeśli płytka nie wróci w ciągu 30 s.</span>
          </div>
        </div>
      )}

      <TwoCol
        left={
          <>
            <Card>
              <CardHead
                title="Łączność · dane zgłaszane przez płytkę"
                right={
                  <span className="row" style={sx("gap:6px;font-size:11.5px;color:#A1A1AA")}>
                    <Dot color="#46C28E" />
                    odświeżanie co {busyPoll ? "1 s" : "2 s"}
                  </span>
                }
              />
              <div style={sx("display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0 24px;padding:4px 14px 8px")}>
                <Kv l="Ostatni heartbeat" v={ago(d.lastHeartbeatAt, now)} />
                <Kv l="Ostatnie odpytanie (poll)" v={ago(d.lastPollAt, now)} />
                <Kv l="Firmware" v={d.firmwareVersion ?? "—"} />
                <Kv l="IP / RSSI" v={`${d.ip ?? "—"} / ${d.rssi != null ? `${d.rssi}${NBSP}dBm` : "—"}`} />
                <Kv l="Czas pracy" v={d.uptimeS != null ? `${N(Math.floor(d.uptimeS / 60))}${NBSP}min` : "—"} />
                <Kv
                  l="Konfiguracja GPIO"
                  v={cfgOk ? `zastosowana (${d.configVersion})` : `oczekuje na pobranie (${d.configVersion ?? "brak"} → ${d.expectedConfigVersion})`}
                  color={cfgOk ? "#6FD3A6" : "#F0B45C"}
                />
              </div>
              {d.configError && (
                <p role="alert" style={sx("margin:0 14px 12px;border:1px solid rgba(240,99,99,.4);border-radius:6px;padding:8px 10px;font-size:12.5px;color:#F58A8A")}>
                  Błąd konfiguracji zgłoszony przez ESP32: {reasonText(d.configError)}
                </p>
              )}
            </Card>

            <Card>
              <CardHead title="Polecenia w toku" subBelow="REQUESTED = czeka na odpytanie przez ESP32; DELIVERED = pobrane, czeka na ACK." />
              <div aria-live="polite">
                <CommandsTable items={d.pendingCommands} empty="Brak poleceń w toku." caption="Polecenia w toku" />
              </div>
            </Card>

            <Card>
              <CardHead title="Historia poleceń" subBelow="Ostatnie 30 poleceń — każde zapisane w bazie wraz z wynikiem z ESP32." />
              <CommandsTable items={d.recentCommands} empty="Jeszcze nie wysłano żadnego polecenia." caption="Historia poleceń" />
            </Card>

            <Legacy>
              <AutomationsCard automations={d.automations} outputs={d.outputs} serverNow={d.serverNow} onChanged={onChanged} />
            </Legacy>
            <Legacy>
              <DeviceConfigCard detail={d} facilities={facilities} onChanged={onChanged} />
            </Legacy>
          </>
        }
        right={
          <>
            {d.outputs.length === 0 ? (
              <Card>
                <CardHead title="Sterowanie zdalne" />
                <Empty style={{ fontSize: 12.5 }}>Brak wyjść. Dodaj wyjście LED lub serwo w sekcji Konfiguracja.</Empty>
              </Card>
            ) : (
              d.outputs.map((o) => <OutputCard key={o.id} o={o} d={d} onChanged={onChanged} />)
            )}
            <EnergyCard deviceId={d.device.id} />
            <p className="dim" style={{ fontSize: 11.5 }}>
              „Potwierdzone przez ESP32” oznacza, że płytka ustawiła pin i odczytała go z powrotem — nie jest to niezależny pomiar stanu lampy czy zamka. Niezależną weryfikację daje tylko skonfigurowany czujnik. Instalacja niskonapięciowa (demo) — nigdy 230 V.
            </p>
          </>
        }
      />
    </div>
  );
}

function Kv({ l, v, color }: { l: string; v: string; color?: string }) {
  return (
    <div className="kvl">
      <span className="mut">{l}</span>
      <span className="mono" style={{ textAlign: "right", color }}>
        {v}
      </span>
    </div>
  );
}

// ── Polecenia ──

const STATUS_COLOR: Record<ControlCommand["status"], string> = { REQUESTED: "#F0B45C", DELIVERED: "#F0B45C", ACKED: "#6FD3A6", FAILED: "#F58A8A", EXPIRED: "#F58A8A" };
const STATUS_SHORT: Record<ControlCommand["status"], string> = {
  REQUESTED: "Oczekuje na urządzenie",
  DELIVERED: "Dostarczono — czeka na potwierdzenie",
  ACKED: "Potwierdzone przez ESP32",
  FAILED: "Błąd wykonania",
  EXPIRED: "Wygasło — brak potwierdzenia",
};

const sourceText = (c: ControlCommand) => (c.source === "AUTOMATION" ? `Automatyzacja: ${c.automationName ?? c.automationId ?? "—"}` : `Ręcznie: ${c.actorName ?? c.actorId ?? "operator"}`);
const actionText = (c: ControlCommand) => (c.action === "SET_OUTPUT" ? (c.desiredState === "ON" ? "Włącz" : "Wyłącz") : `Aktywuj serwo${c.durationMs ? ` (${N(c.durationMs / 1000, c.durationMs % 1000 ? 1 : 0)} s)` : ""}`);

function CommandsTable({ items, empty, caption }: { items: ControlCommand[]; empty: string; caption: string }) {
  if (!items.length) return <div style={sx("padding:14px;color:#8A8A93;font-size:12.5px")}>{empty}</div>;
  return (
    <TableScroll minWidth={720} caption={caption} label={caption}>
      <thead>
        <tr>
          <th scope="col" style={{ width: "17%" }}>
            Czas
          </th>
          <th scope="col" style={{ width: "13%" }}>
            Wyjście
          </th>
          <th scope="col" style={{ width: "15%" }}>
            Polecenie
          </th>
          <th scope="col" style={{ width: "20%" }}>
            Źródło
          </th>
          <th scope="col" style={{ width: "17%" }}>
            Status (serwer)
          </th>
          <th scope="col" style={{ width: "18%" }}>
            Powód
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((c) => (
          <tr key={c.id}>
            <RowTh style={{ fontWeight: 400, fontSize: 12 }}>
              <span className="mono">{formatDateTime(c.createdAt)}</span>
            </RowTh>
            <td>
              {c.outputKey}{" "}
              <span className="dim mono" style={{ fontSize: 11 }}>
                GPIO {c.gpio}
              </span>
            </td>
            <td>{actionText(c)}</td>
            <td className="mut" style={{ whiteSpace: "normal" }}>
              {sourceText(c)}
            </td>
            <td style={{ color: STATUS_COLOR[c.status], whiteSpace: "normal" }}>{STATUS_SHORT[c.status]}</td>
            <td className="mut" style={{ whiteSpace: "normal", fontSize: 12 }}>
              {c.reason ? reasonText(c.reason) : "—"}
            </td>
          </tr>
        ))}
      </tbody>
    </TableScroll>
  );
}

/** Kroki przebiegu polecenia wyłącznie z pól serwera (createdAt/deliveredAt/ackAt, odczyt czujnika). */
function serverSteps(cmd: ControlCommand, o: ControlOutput): StepView[] {
  const acked = cmd.status === "ACKED";
  const bad = cmd.status === "FAILED" || cmd.status === "EXPIRED";
  const hasSensor = o.sensorGpio != null;
  const sensorOk = acked && hasSensor && !!o.verifiedAt && !!cmd.ackAt && Date.parse(o.verifiedAt) > Date.parse(cmd.ackAt);
  const raw: { l: string; sub: string; t: string; done: boolean; failed: boolean }[] = [
    { l: "Żądanie utworzone", sub: "Polecenie zapisane na serwerze", t: timeSec(cmd.createdAt), done: true, failed: false },
    {
      l: "Dostarczono do ESP32",
      sub: cmd.deliveredAt ? `Płytka pobrała polecenie${cmd.deliveryCount > 1 ? ` (×${cmd.deliveryCount})` : ""}` : bad ? "Płytka nie pobrała polecenia" : "Czeka na odpytanie przez ESP32",
      t: cmd.deliveredAt ? timeSec(cmd.deliveredAt) : "",
      done: !!cmd.deliveredAt,
      failed: !cmd.deliveredAt && bad,
    },
    {
      l: "Potwierdzone przez ESP32",
      sub: acked
        ? `Zgłoszony stan GPIO: ${cmd.reportedState ?? "?"}${cmd.reportedLevel != null ? `, poziom ${cmd.reportedLevel}` : ""}`
        : bad
          ? reasonText(cmd.reason)
          : "Czeka na ACK płytki",
      t: acked && cmd.ackAt ? timeSec(cmd.ackAt) : "",
      done: acked,
      failed: bad,
    },
  ];
  if (hasSensor)
    raw.push({
      l: "Potwierdzone czujnikiem",
      sub: sensorOk ? "Niezależny odczyt czujnika po ACK" : acked ? "Czeka na odczyt czujnika" : "Po potwierdzeniu ESP32",
      t: sensorOk && o.verifiedAt ? timeSec(o.verifiedAt) : "",
      done: sensorOk,
      failed: false,
    });
  let activeSet = false;
  return raw.map((s, i) => {
    let state: StepView["state"] = s.done ? "done" : s.failed ? "fail" : "idle";
    if (state === "idle" && !activeSet && (!isTerminal(cmd.status) || (acked && hasSensor))) {
      state = "active";
      activeSet = true;
    }
    return { l: s.l, sub: s.sub, t: s.t, state, lineDone: s.done && !!raw[i + 1]?.done };
  });
}

/** Karta wyjścia: stan pinu zgłoszony przez ESP32 vs stan zweryfikowany czujnikiem + polecenia ze statusami serwera. */
function OutputCard({ o, d, onChanged }: { o: ControlOutput; d: ControlDeviceDetail; onChanged: () => void }) {
  const online = d.device.online;
  const cmd = useOutputCommand({ output: o, online, recent: d.recentCommands, onChanged });
  const shown = cmd.shown;
  const hasSensor = o.sensorGpio != null;
  const disReason = !o.enabled
    ? "Wyjście wyłączone w konfiguracji"
    : cmd.isServo && !online
      ? "Serwo można aktywować tylko przy aktywnym połączeniu z ESP32"
      : cmd.inFlight
        ? "Poprzednie polecenie jest w toku"
        : undefined;
  const phaseKind = shown ? (shown.status === "ACKED" ? "ok" : shown.status === "FAILED" || shown.status === "EXPIRED" ? "fail" : "wait") : null;

  return (
    <Card as="section" aria-labelledby={`out-${o.key}-h`} data-testid={`output-${o.key}`} style={{ borderColor: "#2E2E33" }}>
      <CardHead
        id={`out-${o.key}-h`}
        title={`Sterowanie zdalne · ${o.label}`}
        subBelow={
          <>
            {o.kind === "LIGHT" ? "Oświetlenie (LED)" : "Zamek elektroniczny (serwo)"} · GPIO {o.gpio} · klucz <span className="mono">{o.key}</span>
          </>
        }
        right={!o.enabled ? <span className="chip">Wyłączone</span> : undefined}
      />
      <div style={sx("padding:14px;display:flex;flex-direction:column;gap:12px")}>
        <div className="g2f">
          <StateBox label="Stan wyjścia GPIO (zgłoszony przez ESP32)" style={!online ? { opacity: 0.75 } : undefined}>
            <span className="mono" data-testid={`reported-${o.key}`} aria-live="polite" style={{ fontSize: 13.5, fontWeight: 600, color: reportedColor(o, online) }}>
              {reportedLabel(o)}
              {!online && o.reportedState && " · ostatnio zgłoszony"}
            </span>
            <span className="mono dim" style={{ fontSize: 11 }}>
              GPIO {o.gpio}
              {o.reportedLevel != null && ` · poziom ${o.reportedLevel}`}
              {o.reportedAt && ` · ${timeSec(o.reportedAt)}`}
            </span>
          </StateBox>
          <StateBox label="Stan zweryfikowany czujnikiem">
            {hasSensor ? (
              <>
                <span className="mono" aria-live="polite" style={{ fontSize: 13.5, fontWeight: 600, color: o.verifiedState === "ACTIVE" ? "#F0B45C" : o.verifiedState ? "#EDEDEF" : "#8A8A93" }}>
                  {o.verifiedState ? (o.verifiedState === "ACTIVE" ? "Aktywny (czujnik)" : "Nieaktywny (czujnik)") : "brak odczytu czujnika"}
                </span>
                <span className="mono dim" style={{ fontSize: 11 }}>
                  czujnik GPIO {o.sensorGpio}
                  {o.verifiedAt && ` · ${timeSec(o.verifiedAt)}`}
                </span>
              </>
            ) : (
              <span data-testid={`verified-${o.key}`} style={{ fontSize: 13, fontWeight: 500, color: "#A1A1AA" }}>
                niezweryfikowany (brak czujnika)
              </span>
            )}
          </StateBox>
        </div>
        <div className="kvl" style={{ borderBottom: 0, padding: 0 }}>
          <span className="mut">Żądany stan</span>
          <span style={{ fontWeight: 500 }}>{o.activeCommand ? `${o.activeCommand.desiredState} (w toku)` : (o.desiredState ?? <span className="dim">Brak polecenia w toku</span>)}</span>
        </div>

        {shown && phaseKind && (
          <div role="status" aria-live="polite" data-testid={`cmd-status-${o.key}`} style={sx("border:1px solid;border-radius:6px;padding:8px 10px;font-size:12.5px;font-weight:500", PHASE_BOX[phaseKind])}>
            {commandStatusText(shown)}
          </div>
        )}

        <div className={cmd.isServo ? undefined : "g2f"}>
          {cmd.isServo ? (
            <Btn style={{ height: 34, width: "100%" }} disabled={cmd.disabled} title={disReason} onClick={cmd.pulseServo}>
              Aktywuj serwo (zamek)
            </Btn>
          ) : (
            <>
              <Btn style={{ height: 34 }} disabled={cmd.disabled} title={disReason} onClick={() => cmd.setOutput("ON")}>
                Włącz
              </Btn>
              <Btn style={{ height: 34 }} disabled={cmd.disabled} title={disReason} onClick={() => cmd.setOutput("OFF")}>
                Wyłącz
              </Btn>
            </>
          )}
        </div>
        {cmd.busy && (
          <span className="dim" role="status" style={{ fontSize: 12 }}>
            Wysyłanie polecenia…
          </span>
        )}
        {!o.enabled && <NoControl role="note">Wyjście wyłączone w konfiguracji — sterowanie niedostępne.</NoControl>}
        {cmd.isServo && !online && <NoControl role="note">Serwo zamka można aktywować tylko przy aktywnym połączeniu z ESP32.</NoControl>}
        {!cmd.isServo && !online && <NoControl role="note">Urządzenie offline — polecenie wygaśnie po 30 s bez potwierdzenia.</NoControl>}
        {cmd.inFlight && (
          <span className="dim" style={{ fontSize: 11.5 }}>
            Przyciski zablokowane do czasu potwierdzenia lub wygaśnięcia bieżącego polecenia.
          </span>
        )}

        {cmd.error != null && (
          <div style={sx("display:flex;flex-direction:column;gap:8px")}>
            <p role="alert" style={sx("border:1px solid rgba(240,99,99,.4);border-radius:6px;padding:8px 10px;font-size:12.5px;color:#F58A8A;background:rgba(240,99,99,.06)")}>
              {apiErrorText(cmd.error)}
            </p>
            {cmd.canResendSame && (
              <Btn size="sm" style={{ alignSelf: "flex-start" }} disabled={cmd.busy} onClick={cmd.resendSame}>
                Ponów wysyłkę (to samo żądanie)
              </Btn>
            )}
          </div>
        )}

        {shown && (
          <>
            <p style={{ fontSize: 12.5 }}>
              <span className="mut">Polecenie: </span>
              <span style={{ fontWeight: 500 }}>
                {shown.action === "SET_OUTPUT" ? `${shown.desiredState === "ON" ? "Włącz" : "Wyłącz"} (GPIO ${shown.gpio})` : `Aktywuj serwo${shown.durationMs ? ` na ${N(shown.durationMs / 1000, shown.durationMs % 1000 ? 1 : 0)} s` : ""} (GPIO ${shown.gpio})`}
              </span>
              <span className="dim"> · {sourceText(shown)}</span>
            </p>
            <Stepper steps={serverSteps(shown, o)} />
            {(shown.status === "FAILED" || shown.status === "EXPIRED") && (
              <FailBox
                testId={`cmd-failure-${o.key}`}
                title="Polecenie nie zostało potwierdzone. Nie traktujemy polecenia jako wykonanego."
                action={
                  <Btn style={{ alignSelf: "flex-start" }} disabled={cmd.busy || cmd.inFlight || (cmd.isServo && !online)} onClick={cmd.retryShown}>
                    Ponów polecenie
                  </Btn>
                }
              >
                Nie wiemy, czy wyjście zmieniło stan. Powód: {reasonText(shown.reason)}. Ostatni zgłoszony stan GPIO: {reportedLabel(o)}.
              </FailBox>
            )}
          </>
        )}
        {cmd.pollError != null && (
          <span className="dim" style={{ fontSize: 11.5 }}>
            Nie udało się odświeżyć statusu polecenia: {apiErrorText(cmd.pollError)}
          </span>
        )}
      </div>
    </Card>
  );
}

// ── Szacunek energii (GET /control/energy) ──

function EnergyCard({ deviceId }: { deviceId: string }) {
  const q = useQuery((signal) => controlApi.energy({ deviceId }, signal), [deviceId], { pollMs: 10000 });
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  async function savePrice() {
    const v = Number(price.replace(",", "."));
    if (!price.trim() || !Number.isFinite(v) || v < 0.01 || v > 20) {
      setError(new Error("Cena musi mieścić się w zakresie 0,01–20 zł/kWh"));
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await controlApi.updateEnergySettings(v, deviceId);
      setSaved(true);
      setPrice("");
      await q.refetch();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const e = q.data;
  return (
    <Card as="section" aria-labelledby="en-h" style={{ borderColor: "rgba(232,163,61,.35)" }}>
      <CardHead id="en-h" title="Szacowany unikniony koszt" right={<span className="tag te">Szacunek — nie pomiar</span>} />
      {q.loading ? (
        <div role="status" style={sx("padding:14px;color:#8A8A93;font-size:12.5px")}>
          Ładowanie szacunku…
        </div>
      ) : q.error && !e ? (
        <p role="alert" style={sx("padding:14px;font-size:12.5px;color:#F58A8A")}>
          {apiErrorText(q.error)}
        </p>
      ) : e ? (
        <>
          <div style={{ padding: "4px 14px 8px" }}>
            <div className="kvl">
              <span className="mut">Ostatnie 30 dni, potwierdzone wyłączenia</span>
              <span className="mono" style={{ fontWeight: 600 }} data-testid="energy-total-cost">
                ≈ {ZL(e.totals.avoidedCostPln, 2)}
              </span>
            </div>
            <div className="kvl">
              <span className="mut">Uniknięta energia</span>
              <span className="mono">≈ {N(e.totals.avoidedKwh, 3)} kWh</span>
            </div>
            <div className="kvl">
              <span className="mut">Wzór</span>
              <span className="mono" style={{ textAlign: "right" }}>
                {e.formula || "P kW × t h × C zł/kWh"}
              </span>
            </div>
            <div className="kvl">
              <span className="mut">Cena energii (C)</span>
              <span className="mono">{ZL(e.pricePlnPerKwh, 2)}/kWh</span>
            </div>
            {e.items.map((it) => (
              <div key={it.outputId} className="kvl">
                <span className="mut">
                  {it.label} · {N(it.nominalPowerW)} W × {N(it.avoidedHours, 2)} h ({it.runsCounted} wył.)
                </span>
                <span className="mono">≈ {ZL(it.avoidedCostPln, 2)}</span>
              </div>
            ))}
          </div>
          {e.assumptions.length > 0 && (
            <ul className="dim" style={sx("font-size:11.5px;padding:0 14px 10px 30px;margin:0;display:flex;flex-direction:column;gap:2px")}>
              {e.assumptions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}
          <p className="dim" style={sx("font-size:11.5px;padding:0 14px 10px")}>
            Moc nominalna i cena energii to wartości konfiguracyjne; ESP32 nie mierzy zużycia.
          </p>
        </>
      ) : null}
      <div style={sx("padding:0 14px 14px;display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end")}>
        <Field label="Cena energii [zł/kWh]" style={{ flex: "1 1 140px" }} error={error != null ? apiErrorText(error) : undefined}>
          {({ id, describedBy, invalid }) => <Input id={id} inputMode="decimal" className="mono" placeholder="0,92" value={price} aria-describedby={describedBy} aria-invalid={invalid || undefined} onChange={(ev) => setPrice(ev.target.value)} />}
        </Field>
        <Btn onClick={savePrice} disabled={busy} style={{ height: 30 }}>
          {busy ? "Zapisywanie…" : "Zapisz cenę"}
        </Btn>
        <span role="status" aria-live="polite" className="dim" style={{ fontSize: 11.5 }}>
          {saved ? "Zapisano" : ""}
        </span>
      </div>
    </Card>
  );
}
