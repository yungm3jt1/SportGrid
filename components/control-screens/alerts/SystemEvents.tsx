"use client";

/**
 * Zdarzenia systemu (G4) — DANE REALNE pilotażu z /api/v1/events (nie demo): alarmy ESP32, brak łączności,
 * polecenia urządzeń, rezerwacje. Filtr wagi jest wspólny z listą alertów (state.aSev).
 * Ten sam dziennik (z filtrem obiektu) jest na ekranie Urządzenia w panelu „Dziennik zdarzeń”.
 */
import { useState } from "react";
import { useSession } from "@/components/auth/Session";
import { Btn, LnkLink, href, sx, useControl } from "@/components/control-ui";
import { apiErrorText } from "@/components/control/shared";
import { formatDateTime, getApi, type Event, type Severity } from "@/lib/client";
import { useCatalog } from "@/lib/client/catalog";
import { useQuery } from "@/lib/client/hooks";

const POLL_MS = 10000;
const PAGE = 8;
/** Waga backendu → [kolor kropki, etykieta] w palecie CONTROL. */
const SEV: Record<Severity, [string, string]> = {
  CRITICAL: ["#F06363", "Krytyczny"],
  WARNING: ["#E8A33D", "Ostrzeżenie"],
  INFO: ["#7AA2F7", "Informacja"],
};
const FROM_UI: Record<string, Severity | undefined> = { all: undefined, crit: "CRITICAL", warn: "WARNING", info: "INFO" };

export function SystemEvents() {
  const { state } = useControl();
  const severity = FROM_UI[state.aSev];
  const { serverNow } = useSession();
  const catalog = useCatalog();
  // „Wszystkie” = krytyczne + ostrzeżenia (zdarzenia INFO to głównie rezerwacje — szum na ekranie alertów)
  const q = useQuery(
    async () => {
      if (severity) return (await getApi().events({ severity, limit: 60 })).items;
      const [c, w] = await Promise.all([getApi().events({ severity: "CRITICAL", limit: 30 }), getApi().events({ severity: "WARNING", limit: 30 })]);
      return [...c.items, ...w.items].sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0));
    },
    [severity],
    { pollMs: POLL_MS },
  );
  const [visible, setVisible] = useState(PAGE);
  const names = new Map((catalog.data?.facilities ?? []).map((f) => [f.id, f.name]));
  // seed zawiera zdarzenia z przyszłymi znacznikami (np. płatności naprzód) — tylko to, co już się wydarzyło
  const nowIso = new Date(serverNow() + 60_000).toISOString();
  const items: Event[] = (q.data ?? []).filter((e) => e.timestamp <= nowIso);

  return (
    <section className="card" aria-labelledby="sgc-al-sys" data-testid="system-events">
      <div className="ch">
        <div style={sx("display:flex;flex-direction:column;gap:1px;min-width:0")}>
          <div className="row" style={sx("gap:10px;flex-wrap:wrap")}>
            <h2 className="ct" id="sgc-al-sys" style={{ margin: 0 }}>
              Zdarzenia systemu (dane pilotażu)
            </h2>
            <span className="tag tm">Dane z systemu</span>
          </div>
          <span className="dim" style={sx("font-size:11.5px;white-space:normal")}>
            Zdarzenia zapisane przez backend: urządzenia ESP32, łączność, polecenia, rezerwacje. Filtr wagi jak wyżej („Wszystkie” = krytyczne i ostrzeżenia); odświeżanie co {POLL_MS / 1000} s.
          </span>
        </div>
        <LnkLink href={href.devices()}>Pełny dziennik w Urządzeniach</LnkLink>
      </div>
      {q.loading ? (
        <div role="status" style={sx("padding:14px;color:#8A8A93;font-size:12.5px")}>
          Ładowanie zdarzeń…
        </div>
      ) : q.error ? (
        <div style={sx("padding:14px;display:flex;flex-direction:column;gap:8px;align-items:flex-start")}>
          <p role="alert" style={sx("border:1px solid rgba(240,99,99,.35);border-radius:6px;padding:8px 10px;font-size:12.5px;color:#F58A8A")}>
            {apiErrorText(q.error)}
          </p>
          <Btn size="sm" onClick={() => void q.refetch()}>
            Spróbuj ponownie
          </Btn>
        </div>
      ) : items.length === 0 ? (
        <div style={sx("padding:24px;text-align:center;color:#8A8A93")}>Brak zdarzeń dla wybranej wagi</div>
      ) : (
        <>
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }} aria-label="Zdarzenia systemu, najnowsze pierwsze">
            {items.slice(0, visible).map((e) => {
              const [c, l] = SEV[e.severity];
              return (
                <li key={e.id} style={sx("padding:10px 14px;border-bottom:1px solid #1A1A1E;display:flex;gap:10px;align-items:flex-start")}>
                  <span className="dot" aria-hidden="true" style={sx("margin-top:5px", "background:" + c)} />
                  <div style={sx("display:flex;flex-direction:column;gap:2px;min-width:0;flex:1")}>
                    <span style={sx("font-size:12.5px;white-space:normal;color:#EDEDEF")}>
                      <span className="sgc-sr">{l}: </span>
                      {e.message}
                    </span>
                    <span style={sx("font-size:11.5px;color:#8A8A93;white-space:normal")}>
                      {names.get(e.facilityId) ?? e.facilityId}
                      {e.deviceId && <span className="mono">{" · " + e.deviceId}</span>}
                      {e.metadata?.simulated === true && " · symulacja"}
                    </span>
                  </div>
                  <span style={sx("display:flex;flex-direction:column;align-items:flex-end;gap:2px;flex:none")}>
                    <time className="mono dim" style={sx("font-size:11px")} dateTime={e.timestamp}>
                      {formatDateTime(e.timestamp)}
                    </time>
                    <span style={sx("font-size:11px;color:#A1A1AA")}>{l}</span>
                  </span>
                </li>
              );
            })}
          </ol>
          {items.length > visible && (
            <div style={sx("padding:10px 14px")}>
              <Btn size="sm" variant="ghost" onClick={() => setVisible((v) => v + PAGE * 2)}>
                Pokaż więcej ({items.length - visible})
              </Btn>
            </div>
          )}
        </>
      )}
    </section>
  );
}
