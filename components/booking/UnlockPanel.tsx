"use client";

import { useEffect, useRef, useState } from "react";
import { getApi, isApiError, newRequestId, userMessage, type DoorState } from "@/lib/client";
import { Button } from "../ui/Button";
import { Spinner } from "../ui/Spinner";
import { Notice } from "../ui/States";

const POLL_MS = 800;

type Phase =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "waiting"; commandId: string; expiresAt: string }
  | { kind: "acked"; door?: DoorState | null }
  | { kind: "failed"; message: string; planB: boolean };

const COMMAND_REASON: Record<string, string> = {
  NO_ACK_BEFORE_TTL: "Urządzenie odebrało polecenie, ale nie potwierdziło wykonania w czasie.",
  NOT_DELIVERED_BEFORE_TTL: "Urządzenie nie odebrało polecenia w czasie (brak łączności).",
  DEVICE_FAILURE: "Urządzenie zgłosiło błąd wykonania.",
};

/**
 * „Otwórz wejście” — wyłącznie przez wspólne API (POST /access/unlock → GET /access/commands/:id).
 * 202 ≠ otwarcie: pokazujemy „Oczekiwanie na urządzenie”, potem status komendy.
 * ACK → „Polecenie wykonane”; „Drzwi otwarte” tylko gdy czujnik zgłosi OPEN (reportedDoorState).
 * Jeden requestId na kliknięcie + blokada przycisku = brak wielokrotnych komend.
 */
export function UnlockPanel({ bookingId, deviceId, label }: { bookingId: string; deviceId: string; label: string }) {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const inFlight = useRef(false);

  useEffect(() => {
    if (phase.kind !== "waiting") return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const deadline = Date.parse(phase.expiresAt) + 5000; // zapas na opóźnienie sieci
    const tick = async () => {
      if (stop) return;
      try {
        const st = await getApi().command(phase.commandId);
        if (stop) return;
        if (st.status === "ACKED") return setPhase({ kind: "acked", door: st.reportedDoorState });
        if (st.status === "FAILED")
          return setPhase({ kind: "failed", message: COMMAND_REASON[st.reason ?? ""] ?? st.reason ?? "Urządzenie zgłosiło błąd.", planB: true });
        if (st.status === "EXPIRED")
          return setPhase({ kind: "failed", message: COMMAND_REASON[st.reason ?? ""] ?? "Polecenie wygasło bez potwierdzenia.", planB: true });
      } catch {
        /* chwilowy błąd sieci — próbujemy dalej do terminu */
      }
      if (Date.now() > deadline) return setPhase({ kind: "failed", message: "Brak potwierdzenia z urządzenia.", planB: true });
      timer = setTimeout(tick, POLL_MS);
    };
    timer = setTimeout(tick, POLL_MS);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [phase]);

  async function send() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPhase({ kind: "sending" });
    try {
      const res = await getApi().unlock({ bookingId, deviceId, requestId: newRequestId() });
      setPhase({ kind: "waiting", commandId: res.commandId, expiresAt: res.expiresAt });
    } catch (e) {
      const planB = isApiError(e) && (e.status === 503 || e.status === 0);
      setPhase({ kind: "failed", message: userMessage(e), planB });
    } finally {
      inFlight.current = false;
    }
  }

  const busy = phase.kind === "sending" || phase.kind === "waiting";

  return (
    <div className="space-y-2" data-testid={`unlock-${deviceId}`}>
      <Button size="lg" block onClick={send} loading={busy}>
        {phase.kind === "acked" || phase.kind === "failed" ? `Spróbuj ponownie: ${label}` : `Otwórz: ${label}`}
      </Button>
      <div aria-live="polite">
        {phase.kind === "sending" && <Spinner className="size-4" label="Wysyłanie polecenia…" />}
        {phase.kind === "waiting" && <Spinner className="size-4" label="Oczekiwanie na urządzenie…" />}
        {phase.kind === "acked" && (
          <Notice tone="ok" title="Polecenie wykonane">
            {phase.door === "OPEN"
              ? "Czujnik potwierdza: drzwi otwarte."
              : "Urządzenie potwierdziło polecenie. Stan drzwi nie jest potwierdzony czujnikiem — sprawdź wejście."}
          </Notice>
        )}
        {phase.kind === "failed" && (
          <Notice tone={phase.planB ? "warn" : "danger"} title={phase.planB ? "Nie udało się otworzyć — plan B" : "Nie można otworzyć"}>
            <p>{phase.message}</p>
            {phase.planB && <p className="mt-1">Pokaż kod biletu obsłudze obiektu lub skontaktuj się z dyspozytorem MOSiR. Nie próbuj wchodzić innym wejściem.</p>}
          </Notice>
        )}
      </div>
    </div>
  );
}
