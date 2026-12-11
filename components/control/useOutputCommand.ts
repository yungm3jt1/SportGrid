"use client";

/**
 * [CONTROL G3] Logika poleceń jednego wyjścia ESP32 bez warstwy wizualnej — ten sam przebieg co w CommandControl
 * (CommandControl zostaje bez zmian dla zgodności wstecznej; ekran CONTROL rysuje własny wygląd na tym hooku).
 *
 * Zasady (PLAN §3):
 *  - status wyłącznie z serwera (REQUESTED → DELIVERED → ACKED / FAILED / EXPIRED) — nigdy sukces przed ACK;
 *  - requestId generowany raz na kliknięcie; po błędzie sieci ponawiamy z TYM SAMYM (serwer zwróci istniejące polecenie);
 *  - „Ponów polecenie” po FAILED/EXPIRED tworzy NOWE żądanie (nowy requestId) — świadoma decyzja operatora;
 *  - 409 COMMAND_IN_PROGRESS: śledzimy polecenie, które już trwa, zamiast tworzyć drugie.
 */
import { useEffect, useRef, useState } from "react";
import { isApiError, newRequestId } from "@/lib/client";
import { useQuery } from "@/lib/client/hooks";
import { controlApi, isTerminal, type ControlCommand, type ControlOutput, type SendCommandBody } from "./controlApi";

type NoId = { action: "SET_OUTPUT"; state: "ON" | "OFF" } | { action: "PULSE_SERVO"; durationMs?: number };

export interface OutputCommandState {
  /** polecenie do pokazania: śledzone (świeże z serwera) → aktywne → ostatnie z historii tego wyjścia */
  shown: ControlCommand | null;
  /** jakieś polecenie tego wyjścia jest w drodze (REQUESTED/DELIVERED) */
  inFlight: boolean;
  /** trwa wysyłka POST */
  busy: boolean;
  /** błąd ostatniej wysyłki */
  error: unknown;
  /** błąd odświeżania statusu śledzonego polecenia */
  pollError: unknown;
  /** po błędzie sieci (status 0): można ponowić TO SAMO żądanie */
  canResendSame: boolean;
  isServo: boolean;
  /** przyciski poleceń zablokowane */
  disabled: boolean;
  setOutput: (state: "ON" | "OFF") => void;
  pulseServo: () => void;
  /** ponowienie po błędzie sieci z tym samym requestId */
  resendSame: () => void;
  /** nowe polecenie identyczne z pokazanym (po FAILED/EXPIRED) */
  retryShown: () => void;
}

export function useOutputCommand({ output, online, recent, onChanged }: { output: ControlOutput; online: boolean; recent: ControlCommand[]; onChanged: () => void }): OutputCommandState {
  const [trackedId, setTrackedId] = useState<string | null>(null);
  const [initial, setInitial] = useState<ControlCommand | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [netRetry, setNetRetry] = useState<SendCommandBody | null>(null);
  const [live, setLive] = useState(true);

  // szybki polling pojedynczego polecenia (1 s) — status zmienia się dopiero po odpytaniu ESP32 i jego ACK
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

  const fromDetail = (id: string) => (output.activeCommand?.id === id ? output.activeCommand : recent.find((c) => c.id === id)) ?? null;
  const tracked = trackedId ? ((cmdQ.data?.command.id === trackedId ? cmdQ.data.command : null) ?? fromDetail(trackedId) ?? (initial?.id === trackedId ? initial : null)) : null;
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
      setNetRetry(isApiError(e) && e.status === 0 ? body : null);
      if (isApiError(e) && e.details?.reason === "COMMAND_IN_PROGRESS" && typeof e.details.commandId === "string") {
        setLive(true);
        setTrackedId(e.details.commandId);
      }
    } finally {
      setBusy(false);
    }
  }

  const newBody = (b: NoId): SendCommandBody => ({ ...b, requestId: newRequestId() });
  const isServo = output.kind === "SERVO_ACCESS";

  return {
    shown,
    inFlight,
    busy,
    error,
    pollError: cmdQ.error,
    canResendSame: !!netRetry,
    isServo,
    disabled: busy || inFlight || !output.enabled || (isServo && !online),
    setOutput: (state) => void send(newBody({ action: "SET_OUTPUT", state })),
    pulseServo: () => void send(newBody({ action: "PULSE_SERVO" })),
    resendSame: () => {
      if (netRetry) void send(netRetry);
    },
    retryShown: () => {
      if (!shown) return;
      void send(shown.action === "SET_OUTPUT" ? newBody({ action: "SET_OUTPUT", state: shown.desiredState as "ON" | "OFF" }) : newBody({ action: "PULSE_SERVO" }));
    },
  };
}
