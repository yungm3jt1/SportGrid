"use client";

import { useEffect, useRef, useState } from "react";
import { isApiError, newRequestId } from "@/lib/client";
import { useQuery } from "@/lib/client/hooks";
import { Button } from "../ui/Button";
import { Notice } from "../ui/States";
import { cn } from "../ui/cn";
import { controlApi, isTerminal, type ControlCommand, type ControlOutput, type SendCommandBody } from "./controlApi";
import { apiErrorText, commandStatusText, ErrorLine, reasonText, timeSec } from "./shared";

/**
 * Przebieg polecenia — kroki wyłącznie z pól serwera (createdAt/deliveredAt/ackAt).
 * Nigdy nie zaznaczamy „Potwierdzone”, dopóki serwer nie zwróci status=ACKED.
 */
export function CommandStepper({ cmd, output }: { cmd: ControlCommand; output: ControlOutput }) {
  const acked = cmd.status === "ACKED";
  const hasSensor = output.sensorGpio != null;
  const sensorOk = acked && hasSensor && !!output.verifiedAt && !!cmd.ackAt && Date.parse(output.verifiedAt) > Date.parse(cmd.ackAt);
  const steps: { label: string; done: boolean; detail?: string; failed?: boolean }[] = [
    { label: "Utworzono", done: true, detail: timeSec(cmd.createdAt) },
    {
      label: "Dostarczono do ESP32",
      done: !!cmd.deliveredAt,
      detail: cmd.deliveredAt ? `${timeSec(cmd.deliveredAt)}${cmd.deliveryCount > 1 ? ` · ×${cmd.deliveryCount}` : ""}` : undefined,
      failed: !cmd.deliveredAt && (cmd.status === "EXPIRED" || cmd.status === "FAILED"),
    },
    {
      label: "Potwierdzone przez ESP32",
      done: acked,
      failed: cmd.status === "FAILED" || cmd.status === "EXPIRED",
      detail: acked
        ? `${cmd.ackAt ? timeSec(cmd.ackAt) : ""} · zgłoszony stan GPIO: ${cmd.reportedState ?? "?"}${cmd.reportedLevel != null ? `, poziom ${cmd.reportedLevel}` : ""}`
        : undefined,
    },
  ];
  if (hasSensor) steps.push({ label: "Potwierdzone czujnikiem", done: sensorOk, detail: sensorOk && output.verifiedAt ? timeSec(output.verifiedAt) : acked ? "czeka na odczyt czujnika" : undefined });

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Przebieg polecenia</p>
      <ol className="space-y-1.5">
        {steps.map((s, i) => (
          <li key={s.label} className="flex items-start gap-2 text-sm">
            <span
              aria-hidden="true"
              className={cn(
                "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border text-[11px] font-semibold",
                s.done ? "border-ok bg-ok text-white" : s.failed ? "border-danger bg-danger-soft text-danger" : "border-line-strong text-ink-muted",
              )}
            >
              {s.done ? "✓" : s.failed ? "✕" : i + 1}
            </span>
            <span>
              <span className={cn(s.done ? "text-ink" : "text-ink-muted")}>
                {s.label}
                <span className="sr-only">{s.done ? " — zakończone" : s.failed ? " — nie nastąpiło" : " — oczekuje"}</span>
              </span>
              {s.detail && <span className="block text-xs text-ink-muted tabular">{s.detail}</span>}
            </span>
          </li>
        ))}
      </ol>
      <p role="status" aria-live="polite" data-testid={`cmd-status-${output.key}`} className={cn("text-sm font-medium", cmd.status === "ACKED" ? "text-ok" : cmd.status === "FAILED" || cmd.status === "EXPIRED" ? "text-danger" : "text-info")}>
        {commandStatusText(cmd)}
      </p>
    </div>
  );
}

type Attempt = { body: SendCommandBody };

/**
 * Przyciski poleceń dla jednego wyjścia + śledzenie ostatniego polecenia.
 * - requestId generowany raz na kliknięcie; po błędzie sieci ponawiamy z TYM SAMYM (serwer zwróci istniejące polecenie);
 * - „Ponów polecenie” po FAILED/EXPIRED tworzy NOWE żądanie (nowy requestId) — świadoma decyzja operatora.
 */
export function CommandControl({ output, online, recent, onChanged }: { output: ControlOutput; online: boolean; recent: ControlCommand[]; onChanged: () => void }) {
  const [trackedId, setTrackedId] = useState<string | null>(null);
  const [initial, setInitial] = useState<ControlCommand | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [netRetry, setNetRetry] = useState<Attempt | null>(null);
  const [live, setLive] = useState(true);

  // Szybki polling pojedynczego polecenia (1 s) — status zmienia się dopiero po odpytaniu ESP32 i jego ACK
  const cmdQ = useQuery((signal) => controlApi.getCommand(trackedId!, signal), [trackedId], { enabled: !!trackedId, pollMs: live ? 1000 : undefined });
  const prevStatus = useRef<string | null>(null);
  useEffect(() => {
    const st = cmdQ.data?.command.status;
    if (!st) return;
    setLive(!isTerminal(st));
    // po stanie końcowym odśwież szczegóły urządzenia (zgłoszony stan wyjścia, historia)
    if (isTerminal(st) && prevStatus.current !== st) onChanged();
    prevStatus.current = st;
  }, [cmdQ.data, onChanged]);

  // Polecenie do pokazania: śledzone (świeże z serwera) → aktywne → ostatnie z historii tego wyjścia
  const fromDetail = (id: string) => (output.activeCommand?.id === id ? output.activeCommand : recent.find((c) => c.id === id)) ?? null;
  const tracked = trackedId ? (cmdQ.data?.command.id === trackedId ? cmdQ.data.command : null) ?? fromDetail(trackedId) ?? (initial?.id === trackedId ? initial : null) : null;
  const shown = tracked ?? output.activeCommand ?? recent.find((c) => c.outputId === output.id) ?? null;
  const inFlight = !!output.activeCommand || (!!tracked && !isTerminal(tracked.status));

  async function send(body: SendCommandBody) {
    setBusy(true);
    setError(null);
    try {
      const res = await controlApi.sendCommand(output.id, body);
      setNetRetry(null);
      setInitial(res.command);
      setLive(true);
      prevStatus.current = null;
      setTrackedId(res.command.id);
      onChanged();
    } catch (e) {
      setError(e);
      if (isApiError(e) && e.status === 0) setNetRetry({ body });
      else setNetRetry(null);
      // 409 COMMAND_IN_PROGRESS: pokaż przebieg polecenia, które już trwa, zamiast tworzyć drugie
      if (isApiError(e) && e.details?.reason === "COMMAND_IN_PROGRESS" && typeof e.details.commandId === "string") {
        setLive(true);
        setTrackedId(e.details.commandId);
      }
    } finally {
      setBusy(false);
    }
  }

  type NoId = { action: "SET_OUTPUT"; state: "ON" | "OFF" } | { action: "PULSE_SERVO"; durationMs?: number };
  const newBody = (b: NoId): SendCommandBody => ({ ...b, requestId: newRequestId() });
  const retryBody = (c: ControlCommand): SendCommandBody =>
    c.action === "SET_OUTPUT" ? newBody({ action: "SET_OUTPUT", state: c.desiredState as "ON" | "OFF" }) : newBody({ action: "PULSE_SERVO" });

  const isServo = output.kind === "SERVO_ACCESS";
  const disabled = busy || inFlight || !output.enabled || (isServo && !online);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {isServo ? (
          <Button onClick={() => send(newBody({ action: "PULSE_SERVO" }))} disabled={disabled} loading={busy}>
            Aktywuj serwo (zamek)
          </Button>
        ) : (
          <>
            <Button onClick={() => send(newBody({ action: "SET_OUTPUT", state: "ON" }))} disabled={disabled} loading={busy}>
              Włącz
            </Button>
            <Button variant="secondary" onClick={() => send(newBody({ action: "SET_OUTPUT", state: "OFF" }))} disabled={disabled}>
              Wyłącz
            </Button>
          </>
        )}
      </div>
      {!output.enabled && <p className="text-sm text-ink-muted">Wyjście wyłączone w konfiguracji — sterowanie niedostępne.</p>}
      {isServo && !online && <p className="text-sm text-ink-muted">Serwo zamka można aktywować tylko przy aktywnym połączeniu z ESP32.</p>}
      {!isServo && !online && (
        <Notice tone="warn">Urządzenie offline — polecenie wygaśnie po 30 s bez potwierdzenia.</Notice>
      )}
      {inFlight && <p className="text-xs text-ink-muted">Przyciski zablokowane do czasu potwierdzenia lub wygaśnięcia bieżącego polecenia.</p>}

      {error != null && (
        <div className="space-y-2">
          <ErrorLine error={error} />
          {netRetry && (
            <Button size="sm" variant="secondary" onClick={() => send(netRetry.body)} loading={busy}>
              Ponów wysyłkę (to samo żądanie)
            </Button>
          )}
        </div>
      )}

      {shown && (
        <div className="rounded-md border border-line bg-sunken/40 p-3">
          <p className="mb-2 text-sm">
            <span className="text-ink-muted">Polecenie: </span>
            <span className="font-medium">{shown.action === "SET_OUTPUT" ? `${shown.desiredState === "ON" ? "Włącz" : "Wyłącz"} (GPIO ${shown.gpio})` : `Aktywuj serwo ${shown.durationMs ? `na ${shown.durationMs / 1000} s` : ""} (GPIO ${shown.gpio})`}</span>
            <span className="text-ink-muted"> · {shown.source === "AUTOMATION" ? `Automatyzacja: ${shown.automationName ?? shown.automationId}` : `Ręcznie: ${shown.actorName ?? shown.actorId ?? "operator"}`}</span>
          </p>
          <CommandStepper cmd={shown} output={output} />
          {(shown.status === "FAILED" || shown.status === "EXPIRED") && (
            <div role="alert" className="mt-3 rounded-md border border-danger/25 bg-danger-soft p-3 text-sm" data-testid={`cmd-failure-${output.key}`}>
              <p className="font-semibold text-danger">Polecenie nie zostało potwierdzone. Nie traktujemy polecenia jako wykonanego.</p>
              <p className="mt-0.5">Powód: {reasonText(shown.reason)}</p>
              <Button size="sm" variant="secondary" className="mt-2" disabled={busy || inFlight || (isServo && !online)} onClick={() => send(retryBody(shown))}>
                Ponów polecenie
              </Button>
            </div>
          )}
        </div>
      )}
      {cmdQ.error != null && <p className="text-xs text-ink-muted">Nie udało się odświeżyć statusu polecenia: {apiErrorText(cmdQ.error)}</p>}
    </div>
  );
}
