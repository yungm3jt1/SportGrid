"use client";

import { controlApi } from "@/components/control/controlApi";
import { ago } from "@/components/control/shared";
import { Btn, BtnLink, CardHead, Dot, href, Kpi, KpiStrip, LnkLink, PageHead, RowTh, Screen, sx, TableScroll, Tag, useControl, useScreenTitle } from "@/components/control-ui";
import { INTEG } from "@/lib/demo/control/data";
import { N } from "@/lib/demo/control/format";
import type { Integration } from "@/lib/demo/control/types";
import { useQuery } from "@/lib/client/hooks";
import { userMessage } from "@/lib/client";

// G6: Integracje — 1:1 z projektu (dane DEMO) + sekcja realnych bramek ESP32 zarejestrowanych w systemie (GET /control/devices).

const dotCss = (st: Integration["st"]) =>
  st === "ok" ? "background:#46C28E" : st === "warn" ? "background:#E8A33D" : st === "err" ? "background:#F06363" : "background:transparent;border:1.5px dashed #7AA2F7";
const stLabel = (st: Integration["st"]) => (st === "ok" ? "Połączono" : st === "warn" ? "Częściowo" : st === "err" ? "Błąd" : "Symulacja");
const kindLabel = (k: Integration["kind"]) => (k === "phys" ? "Fizyczna bramka" : k === "sim" ? "Symulowane" : "Integracja zewnętrzna");
const kindCss = (k: Integration["kind"]) => (k === "sim" ? "color:#9DB8F5;border-style:dashed;border-color:rgba(122,162,247,.4)" : k === "phys" ? "color:#EDEDEF" : "color:#A1A1AA");
const count = (st: Integration["st"]) => INTEG.filter((x) => x.st === st).length;
const PTS = INTEG.reduce((a, x) => a + x.pts, 0);

export function IntegrationsScreen() {
  useScreenTitle("Integracje");
  const ctl = useControl();
  const test = (x: Integration) =>
    ctl.flash(
      x.st === "ok"
        ? "Test połączenia „" + x.name + "”: OK, 38 ms (symulacja)"
        : x.st === "sim"
          ? "„" + x.name + "”: urządzenie symulowane w prototypie"
          : "Test połączenia „" + x.name + "”: niepowodzenie (" + x.err + ") (symulacja)",
    );
  return (
    <Screen>
      <PageHead
        title="Integracje"
        sub="Najpierw integrujemy istniejącą infrastrukturę. Nowy sprzęt tylko tam, gdzie brakuje danych."
        demo
        actions={
          <Btn variant="primary" onClick={() => ctl.startWizard({ step: 3 })}>
            Dodaj integrację
          </Btn>
        }
      />
      <KpiStrip label="Stan integracji">
        <Kpi first label="Połączone" value={N(count("ok"))} sub="dane aktualne" />
        <Kpi label="Częściowe" value={N(count("warn"))} valueStyle={sx("color:#F0B45C")} sub="błędy potwierdzeń" />
        <Kpi label="Błąd" value={N(count("err"))} valueStyle={sx("color:#F58A8A")} sub="brak danych" />
        <Kpi label="Symulowane" value={N(count("sim"))} sub="tylko w prototypie" />
        <Kpi label="Punkty danych" value={N(PTS)} sub="mapowane do urządzeń" />
      </KpiStrip>
      <div className="card">
        {/* position:relative — ukryty tekst (.sgc-sr) w ostatniej kolumnie nie może „uciec” poza przewijane pudełko */}
        <TableScroll minWidth={1240} label="Integracje" boxStyle={{ position: "relative" }}>
          <thead>
            <tr>
              <th scope="col" style={{ width: "18%" }}>
                Integracja
              </th>
              <th scope="col" style={{ width: "12%" }}>
                Typ
              </th>
              <th scope="col" style={{ width: "10%" }}>
                Obiekt
              </th>
              <th scope="col" style={{ width: "10%" }}>
                Status
              </th>
              <th scope="col" style={{ width: "8%", textAlign: "right" }}>
                Urządz. / pkt
              </th>
              <th scope="col" style={{ width: "8%" }}>
                Synchronizacja
              </th>
              <th scope="col" style={{ width: "7%" }}>
                Świeżość
              </th>
              <th scope="col" style={{ width: "11%" }}>
                Błędy
              </th>
              <th scope="col" style={{ width: "10%" }}>
                Uprawnienia
              </th>
              <th scope="col" style={{ width: "6%" }}>
                <span className="sgc-sr">Akcje</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {INTEG.map((x) => (
              <tr key={x.name}>
                <RowTh style={sx("white-space:normal")}>
                  <div style={sx("display:flex;flex-direction:column;gap:3px")}>
                    <span>{x.name}</span>
                    <span className="tag" style={sx("align-self:flex-start", kindCss(x.kind))}>
                      {kindLabel(x.kind)}
                    </span>
                  </div>
                </RowTh>
                <td className="mut">{x.type}</td>
                <td>{ctl.fname(x.fac)}</td>
                <td>
                  <span className="row" style={sx("gap:6px")}>
                    <Dot css={dotCss(x.st)} />
                    {stLabel(x.st)}
                  </span>
                </td>
                <td className="mono" style={sx("text-align:right")}>
                  {x.dev} / {x.pts}
                </td>
                <td className="mono dim" style={sx("font-size:12px")}>
                  {x.sync}
                </td>
                <td className="mono" style={sx("font-size:12px")}>
                  {x.fresh}
                </td>
                <td style={sx("white-space:normal;font-size:12px", x.err === "Brak" ? "color:#85858E" : "color:#F0B45C")}>{x.err}</td>
                <td className="mut" style={sx("white-space:normal;font-size:12px")}>
                  {x.perm}
                </td>
                <td>
                  <Btn size="sm" onClick={() => test(x)} aria-label={`Testuj ${x.name}`}>
                    Testuj
                  </Btn>
                </td>
              </tr>
            ))}
          </tbody>
        </TableScroll>
      </div>
      <RealEsp32Card />
    </Screen>
  );
}

/** Realne sterowniki ESP32 z backendu (łączność i heartbeat z serwera) — wejście do sterowania i rejestracji. */
function RealEsp32Card() {
  const q = useQuery((signal) => controlApi.listDevices(undefined, signal), [], { pollMs: 10_000 });
  const items = q.data?.items ?? [];
  const serverNow = q.data ? Date.parse(q.data.serverNow) : 0;
  const online = items.filter((d) => d.device.online).length;
  return (
    <div className="card">
      <CardHead
        title="Fizyczne bramki ESP32 w systemie"
        sub={q.data ? `${N(online)} z ${N(items.length)} ${items.length === 1 ? "urządzenia" : "urządzeń"} online · dane z serwera` : undefined}
        right={
          <div className="row" style={{ flexWrap: "wrap" }}>
            <LnkLink href={href.devices()}>Urządzenia</LnkLink>
            <BtnLink size="sm" href={href.registerEsp32()}>
              Zarejestruj ESP32
            </BtnLink>
          </div>
        }
      />
      {q.loading && !q.data ? (
        <p role="status" className="dim" style={sx("padding:12px 14px;font-size:12.5px")}>
          Ładowanie sterowników ESP32…
        </p>
      ) : q.error && !q.data ? (
        <p role="alert" style={sx("padding:12px 14px;font-size:12.5px;color:#F58A8A")}>
          Nie udało się pobrać listy ESP32: {userMessage(q.error)}
        </p>
      ) : items.length === 0 ? (
        <p className="dim" style={sx("padding:12px 14px;font-size:12.5px")}>
          Brak zarejestrowanych ESP32.
        </p>
      ) : (
        <TableScroll minWidth={640} label="Fizyczne bramki ESP32">
          <thead>
            <tr>
              <th scope="col" style={{ width: "34%" }}>
                Urządzenie
              </th>
              <th scope="col" style={{ width: "26%" }}>
                Obiekt
              </th>
              <th scope="col" style={{ width: "14%" }}>
                Łączność
              </th>
              <th scope="col" style={{ width: "26%" }}>
                Ostatni heartbeat
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((d) => (
              <tr key={d.device.id}>
                <RowTh style={sx("white-space:normal")}>
                  <div style={sx("display:flex;flex-direction:column;gap:3px")}>
                    <LnkLink href={href.device(d.device.id)}>{d.device.name ?? d.device.id}</LnkLink>
                    <span className="row" style={sx("gap:6px")}>
                      <Tag kind="plain" style={sx("color:#EDEDEF")}>
                        {d.firmwareVersion?.startsWith("emu-") ? "Emulator ESP32" : "Fizyczne ESP32"}
                      </Tag>
                      <span className="mono dim" style={sx("font-size:11px;font-weight:400")}>
                        {d.device.id}
                      </span>
                    </span>
                  </div>
                </RowTh>
                <td style={sx("white-space:normal")}>
                  {d.facilityName} · {d.zoneName}
                </td>
                <td>
                  <span className="row" style={sx("gap:6px")}>
                    <Dot css={d.device.online ? "background:#46C28E" : "background:#F06363"} />
                    {d.device.online ? "Online" : "Offline"}
                  </span>
                </td>
                <td className="mono" style={sx("font-size:12px")}>
                  {ago(d.lastHeartbeatAt, serverNow)}
                </td>
              </tr>
            ))}
          </tbody>
        </TableScroll>
      )}
    </div>
  );
}
