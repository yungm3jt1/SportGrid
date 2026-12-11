"use client";

/**
 * Fizyczne sterowniki ESP32 zarejestrowane w systemie (GET /api/v1/control/devices, odświeżanie co 3 s) w stylu CONTROL.
 * To NIE są dane demo: łączność i heartbeat pochodzą z serwera, stany wyjść to stan pinu GPIO zgłoszony przez płytkę.
 * Celowo bez przycisków poleceń — sterowanie tylko w szczegółach urządzenia (widać przebieg i potwierdzenie ACK).
 */
import type { CSSProperties } from "react";
import { useQuery } from "@/lib/client/hooks";
import { controlApi, type ControlDeviceSummary, type ControlOutput } from "@/components/control/controlApi";
import { ago, apiErrorText, reportedLabel } from "@/components/control/shared";
import { Btn, BtnLink, Card, CardHead, Dot, Empty, RowLink, RowTh, TableScroll, href, sx } from "@/components/control-ui";

const POLL_MS = 3000;

/** Plakietka źródła: emulator testowy nigdy nie może udawać fizycznej płytki. */
export function Esp32KindTag({ firmwareVersion, style }: { firmwareVersion: string | null; style?: CSSProperties }) {
  const emu = !!firmwareVersion?.startsWith("emu-");
  return emu ? (
    <span className="tag te" title="Emulator testowy protokołu ESP32 — nie fizyczna płytka" style={style}>
      EMULATOR
    </span>
  ) : (
    <span className="tag tm" title="Fizyczna płytka ESP32 zarejestrowana w systemie" style={style}>
      Fizyczne ESP32
    </span>
  );
}

/** Kolor stanu wyjścia zgłoszonego przez ESP32 (odczyt pinu, nie pomiar). */
export function reportedColor(o: Pick<ControlOutput, "reportedState">, online: boolean): string {
  if (!online || !o.reportedState) return "#8A8A93";
  if (o.reportedState === "ON" || o.reportedState === "UNLOCKED") return "#F0B45C";
  if (o.reportedState === "OFF" || o.reportedState === "LOCKED") return "#EDEDEF";
  return "#8A8A93";
}

export const onlineDot = (online: boolean) => (online ? "background:#46C28E" : "background:transparent;border:1.5px dashed #B4B4BC");

export function RealEsp32Card() {
  const q = useQuery((signal) => controlApi.listDevices(undefined, signal), [], { pollMs: POLL_MS });
  const items = q.data?.items ?? [];
  const serverNow = q.data ? Date.parse(q.data.serverNow) : 0;
  const onlineN = items.filter((d) => d.device.online).length;

  return (
    <Card as="section" aria-labelledby="esp32-h" style={{ borderColor: "#2E2E33" }}>
      <CardHead
        id="esp32-h"
        title="Fizyczne ESP32 w systemie"
        count={q.data ? `${onlineN} z ${items.length} online` : undefined}
        right={
          <span className="row" style={{ gap: 10, flexWrap: "wrap" }}>
            <span className="row" style={sx("gap:6px;font-size:11.5px;color:#A1A1AA")}>
              <Dot color="#46C28E" />
              odświeżanie co 3 s
            </span>
            <BtnLink href={href.registerEsp32()} variant="primary" size="sm">
              Zarejestruj ESP32
            </BtnLink>
          </span>
        }
      />
      {q.loading ? (
        <div role="status" style={sx("padding:14px;color:#8A8A93;font-size:12.5px")}>
          Ładowanie sterowników ESP32…
        </div>
      ) : q.error && !q.data ? (
        <div role="alert" style={sx("padding:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:12.5px;color:#F58A8A")}>
          Nie udało się pobrać sterowników: {apiErrorText(q.error)}
          <Btn size="sm" onClick={() => void q.refetch()}>
            Ponów
          </Btn>
        </div>
      ) : items.length === 0 ? (
        <Empty style={{ fontSize: 12.5 }}>Brak zarejestrowanych ESP32. Zarejestruj płytkę, aby sterować oświetleniem (LED) i zamkiem (serwo) z panelu.</Empty>
      ) : (
        <TableScroll minWidth={1080} caption="Fizyczne sterowniki ESP32" label="Tabela fizycznych sterowników ESP32">
          <thead>
            <tr>
              <th scope="col" style={{ width: "24%" }}>
                Urządzenie
              </th>
              <th scope="col" style={{ width: "17%" }}>
                Obiekt i strefa
              </th>
              <th scope="col" style={{ width: "9%" }}>
                Połączenie
              </th>
              <th scope="col" style={{ width: "15%" }}>
                Ostatni heartbeat
              </th>
              <th scope="col" style={{ width: "25%" }}>
                Wyjścia (stan GPIO zgłoszony)
              </th>
              <th scope="col" style={{ width: "10%" }}>
                Polecenia w toku
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((d) => (
              <Row key={d.device.id} d={d} now={serverNow} />
            ))}
          </tbody>
        </TableScroll>
      )}
      {q.error != null && q.data && (
        <p role="alert" style={sx("padding:8px 14px;font-size:12px;color:#F0B45C;border-top:1px solid #1A1A1E")}>
          Nie udało się odświeżyć — pokazuję ostatni znany stan.
        </p>
      )}
      <p className="dim" style={sx("font-size:11.5px;padding:8px 14px 10px;border-top:1px solid #1A1A1E")}>
        Stany wyjść są zgłaszane przez ESP32 (odczyt pinu GPIO) — to nie jest pomiar stanu fizycznego lampy czy zamka. Polecenia z potwierdzeniem ACK wysyłasz w szczegółach urządzenia.
      </p>
    </Card>
  );
}

function Row({ d, now }: { d: ControlDeviceSummary; now: number }) {
  const online = d.device.online;
  return (
    <tr data-testid={`control-device-${d.device.id}`}>
      <RowTh>
        <div style={sx("display:flex;flex-direction:column;gap:1px")}>
          <RowLink href={href.device(d.device.id)} style={{ whiteSpace: "normal" }}>
            {d.device.name ?? d.device.id}
          </RowLink>
          <span className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <span className="mono" style={sx("font-size:11px;color:#8A8A93;font-weight:400")}>
              {d.device.id}
            </span>
            <Esp32KindTag firmwareVersion={d.firmwareVersion} />
          </span>
        </div>
      </RowTh>
      <td style={{ whiteSpace: "normal" }}>
        {d.facilityName}
        <span className="dim" style={{ display: "block", fontSize: 11.5 }}>
          {d.zoneName}
        </span>
      </td>
      <td>
        <span className="row" style={{ gap: 6 }}>
          <Dot css={onlineDot(online)} />
          {online ? "Online" : "Offline"}
        </span>
      </td>
      <td className="mono dim" style={{ fontSize: 12 }}>
        {ago(d.lastHeartbeatAt, now)}
      </td>
      <td style={{ whiteSpace: "normal" }}>
        <span style={sx("display:flex;flex-direction:column;align-items:flex-start;gap:4px")}>
          {d.outputs.length === 0 && <span className="dim">brak wyjść</span>}
          {d.outputs.map((o) => (
            <span key={o.id} className="chip" style={{ color: reportedColor(o, online) }}>
              <span className="mono" style={{ fontSize: 11 }}>
                {o.key} · GPIO {o.gpio}
              </span>
              {reportedLabel(o)}
              {!online && o.reportedState && " · ostatnio zgłoszony"}
            </span>
          ))}
        </span>
      </td>
      <td className="mono" style={{ color: d.pendingCount ? "#F0B45C" : "#8A8A93" }}>
        {d.pendingCount ? `${d.pendingCount} w toku` : "brak"}
      </td>
    </tr>
  );
}
