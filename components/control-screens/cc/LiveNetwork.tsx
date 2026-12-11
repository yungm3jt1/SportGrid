"use client";

/**
 * Centrum dowodzenia — DANE Z SYSTEMU (nie demo): prawdziwa mapa MapLibre z obiektami z bazy
 * (5 obiektów pilotażu + szkolne obiekty Lublina z OpenStreetMap) oraz KPI liczone na żywo z API:
 * katalog obiektów, urządzenia, zdarzenia krytyczne, dzisiejsze rezerwacje i raport 30 dni.
 */
import "maplibre-gl/dist/maplibre-gl.css";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MlMap, Marker } from "maplibre-gl";
import { Kpi, KpiStrip, href, sx } from "@/components/control-ui";
import { createSgMap, loadMaplibre } from "@/components/resident-app/map/style";
import { getApi } from "@/lib/client";
import { loadCatalog, type Catalog } from "@/lib/client/catalog";
import { useQuery } from "@/lib/client/hooks";
import type { Booking, Device, Event, Facility, FacilityKind } from "@/lib/client/types";

const POLL_MS = 15_000;
const KIND_LABEL: Record<FacilityKind, string> = { POOL: "Basen", PITCH: "Boisko / Orlik", HALL: "Sala gimnastyczna", OTHER: "Inny obiekt" };
const KIND_COLOR: Record<FacilityKind, string> = { POOL: "#7AA2F7", PITCH: "#46C28E", HALL: "#B59CF8", OTHER: "#A1A1AA" };
const zl = (gr: number) => `${new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 0 }).format(gr / 100)} zł`;
const nf = (n: number) => new Intl.NumberFormat("pl-PL").format(n);

/** Początek bieżącej doby w Europe/Warsaw (UTC) względem podanej chwili — zegar serwera, nie przeglądarki. */
function warsawDayStart(now: Date): Date {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const offset = asUtc - Math.floor(now.getTime() / 1000) * 1000;
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day) - offset);
}

export interface LiveNetwork {
  catalog: Catalog;
  devices: Device[];
  critical: Event[];
  today: Booking[];
  serverNow: Date;
  report: { utilization: number; revenueGrosze: number; bookings: number; participants: number; deviceIncidents: number } | null;
}

export function useLiveNetwork() {
  return useQuery<LiveNetwork>(
    async () => {
      const api = getApi();
      const [catalog, meta] = await Promise.all([loadCatalog(), api.meta()]);
      const serverNow = new Date(meta.serverNow);
      const dayStart = warsawDayStart(serverNow);
      const dayEnd = new Date(dayStart.getTime() + 86_400_000);
      const since = new Date(serverNow.getTime() - 86_400_000).toISOString();
      const [devices, events, bookings, report] = await Promise.all([
        api.devices(),
        api.events({ severity: "CRITICAL", since, limit: 200 }),
        api.bookings({ from: dayStart.toISOString(), to: dayEnd.toISOString(), limit: 1000 }),
        api.report({ from: new Date(serverNow.getTime() - 30 * 86_400_000).toISOString(), to: serverNow.toISOString() }).catch(() => null),
      ]);
      return {
        catalog,
        devices: devices.items,
        critical: events.items,
        today: bookings.items.filter((b) => b.status === "CONFIRMED" || b.status === "COMPLETED"),
        serverNow,
        report: report ? report.totals : null,
      };
    },
    [],
    { pollMs: POLL_MS },
  );
}

/** Stan sieci — wyłącznie dane z backendu. */
export function LiveKpis({ data }: { data: LiveNetwork | null }) {
  const facilities = data?.catalog.facilities ?? [];
  const pilot = facilities.filter((f) => f.origin.source === "PILOT").length;
  const devOn = data?.devices.filter((d) => d.online).length ?? 0;
  const devAll = data?.devices.length ?? 0;
  const lowBat = data?.devices.filter((d) => d.batteryPercent != null && d.batteryPercent < 20).length ?? 0;
  const people = data?.today.reduce((s, b) => s + b.partySize, 0) ?? 0;
  const crit = data?.critical.length ?? 0;
  const r = data?.report;
  const dash = data ? undefined : "—";
  return (
    <KpiStrip min={150} label="Stan sieci (dane z systemu)">
      <Kpi first label="Obiekty na mapie" value={dash ?? facilities.length} sub={`${pilot} w pilotażu · ${facilities.length - pilot} szkolnych z OSM`} />
      <Kpi label="Rezerwacje dziś" value={dash ?? data!.today.length} sub={`${nf(people)} ${people === 1 ? "osoba" : "osób"} · potwierdzone`} live />
      <Kpi label="Urządzenia online" value={dash ?? devOn} sub={`z ${devAll}; bateria < 20 %: ${lowBat}`} live />
      <Kpi label="Zdarzenia krytyczne" value={dash ?? crit} valueStyle={crit ? { color: "#F58A8A" } : undefined} sub="ostatnie 24 h (awarie, offline, plan B)" live />
      <Kpi label="Wykorzystanie okien" value={r ? `${Math.round(r.utilization * 100)} %` : "—"} sub="okna MOSiR, ostatnie 30 dni" />
      <Kpi label="Przychód, 30 dni" value={r ? zl(r.revenueGrosze) : "—"} sub={r ? `${nf(r.bookings)} rezerwacji · ${nf(r.participants)} uczestników` : "raport pilotażu"} />
    </KpiStrip>
  );
}

function facilityHealth(f: Facility, devices: Device[]): "crit" | "warn" | "ok" | "none" {
  if (f.status !== "ACTIVE") return "warn";
  if (!devices.length) return "none";
  if (devices.some((d) => !d.online)) return "crit";
  if (devices.some((d) => d.batteryPercent != null && d.batteryPercent < 20)) return "warn";
  return "ok";
}
const HEALTH_COLOR = { crit: "#F06363", warn: "#E8A33D", ok: "#46C28E", none: "transparent" } as const;

function markerEl(f: Facility, health: ReturnType<typeof facilityHealth>, onPick: () => void): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "mk sgc-live-mk";
  el.setAttribute("aria-label", `${f.name} — ${KIND_LABEL[f.kind]}`);
  el.dataset.facility = f.id;
  const pilot = f.origin.source === "PILOT";
  const size = pilot ? 16 : 11;
  Object.assign(el.style, {
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: "50%",
    background: KIND_COLOR[f.kind],
    border: pilot ? "2px solid #EDEDEF" : "1.5px solid #0A0A0B",
    boxShadow: health !== "none" ? `0 0 0 3px ${HEALTH_COLOR[health]}66` : "0 0 0 2px rgba(0,0,0,.4)",
    cursor: "pointer",
    padding: "0",
  } satisfies Partial<CSSStyleDeclaration>);
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    onPick();
  });
  return el;
}

function SidePanel({ f, data, onClose }: { f: Facility; data: LiveNetwork; onClose: () => void }) {
  const school = data.catalog.schoolById.get(f.schoolId);
  const devs = data.devices.filter((d) => d.facilityId === f.id);
  const resIds = new Set(f.resources.map((r) => r.id));
  const today = data.today.filter((b) => resIds.has(b.resourceId));
  const crit = data.critical.filter((e) => e.facilityId === f.id);
  const prices = f.resources.map((r) => r.priceGrossGrosze ?? 0).filter((p) => p > 0);
  return (
    <div
      data-testid="facility-panel"
      role="dialog"
      aria-label={`Obiekt: ${f.name}`}
      style={sx("position:absolute;top:10px;right:10px;bottom:10px;width:min(320px,calc(100% - 20px));background:#111113;border:1px solid #2E2E33;border-radius:8px;display:flex;flex-direction:column;overflow:auto;z-index:2")}
    >
      {f.cover && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={f.cover.url} alt="" style={sx("width:100%;height:120px;object-fit:cover;border-radius:8px 8px 0 0;flex:none")} />
      )}
      <div style={sx("padding:12px 14px;display:flex;flex-direction:column;gap:10px")}>
        <div className="row" style={sx("justify-content:space-between;align-items:flex-start;gap:8px")}>
          <div style={sx("display:flex;flex-direction:column;gap:2px;min-width:0")}>
            <span style={sx("font-weight:600;font-size:13.5px;white-space:normal")}>{f.name}</span>
            <span className="dim" style={sx("font-size:11.5px;white-space:normal")}>
              {KIND_LABEL[f.kind]} · {school?.name ?? f.schoolId}
            </span>
          </div>
          <button type="button" className="btn bg bsm" onClick={onClose} aria-label="Zamknij panel">
            ✕
          </button>
        </div>
        <div className="row" style={sx("gap:6px;flex-wrap:wrap")}>
          <span className="tag tm">{f.origin.source === "PILOT" ? "Pilotaż" : "OpenStreetMap"}</span>
          <span className="tag tm">{f.status === "ACTIVE" ? "Czynny" : f.status === "MAINTENANCE" ? "Serwis" : "Wyłączony"}</span>
        </div>
        <dl style={sx("display:grid;grid-template-columns:auto 1fr;gap:5px 12px;font-size:12px;margin:0")}>
          <dt className="dim">Adres</dt>
          <dd style={{ margin: 0 }}>{f.origin.addressVerified ? f.addressLabel : `${f.addressLabel} (do potwierdzenia)`}</dd>
          <dt className="dim">Zasoby</dt>
          <dd style={{ margin: 0 }}>
            {f.resources.length}
            {prices.length ? ` · od ${zl(Math.min(...prices))}` : ""}
          </dd>
          <dt className="dim">Dziś</dt>
          <dd style={{ margin: 0 }}>
            {today.length} {today.length === 1 ? "rezerwacja" : "rezerwacji"} · {today.reduce((s, b) => s + b.partySize, 0)} os.
          </dd>
          <dt className="dim">Urządzenia</dt>
          <dd style={{ margin: 0 }}>
            {devs.length ? `${devs.filter((d) => d.online).length}/${devs.length} online` : "brak (wejście z QR)"}
          </dd>
          {crit.length > 0 && (
            <>
              <dt className="dim">Alerty 24 h</dt>
              <dd style={{ margin: 0, color: "#F58A8A" }}>{crit[0].message}</dd>
            </>
          )}
        </dl>
        {devs.length > 0 && (
          <ul style={sx("list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px")}>
            {devs.map((d) => (
              <li key={d.id} className="row" style={sx("gap:8px;font-size:12px")}>
                <span className="dot" aria-hidden="true" style={{ background: d.online ? "#46C28E" : "#F06363" }} />
                <span style={sx("flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap")}>{d.name ?? d.id}</span>
                {d.batteryPercent != null && (
                  <span className="mono" style={{ color: d.batteryPercent < 20 ? "#E8A33D" : "#8A8A93" }}>
                    {d.batteryPercent}%
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="row" style={sx("gap:8px;flex-wrap:wrap")}>
          <Link className="btn bsm" href={href.facility(f.id)}>
            Szczegóły obiektu
          </Link>
          <Link className="btn bg bsm" href={href.schedule()}>
            Harmonogram
          </Link>
          {f.origin.osmUrl && (
            <a className="btn bg bsm" href={f.origin.osmUrl} target="_blank" rel="noreferrer">
              OSM
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

/** Prawdziwa mapa obiektów (MapLibre + kafle OpenFreeMap) — punkty z bazy, kolor = rodzaj, obwódka = stan urządzeń. */
export function LiveMapCard({ data, loading }: { data: LiveNetwork | null; loading: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const [sel, setSel] = useState("");
  const [mapFailed, setMapFailed] = useState(false);
  const [ready, setReady] = useState(false);

  const points = useMemo(() => (data?.catalog.facilities ?? []).filter((f) => f.coordinates), [data?.catalog]);
  const devByFac = useMemo(() => {
    const m = new Map<string, Device[]>();
    for (const d of data?.devices ?? []) m.set(d.facilityId, [...(m.get(d.facilityId) ?? []), d]);
    return m;
  }, [data?.devices]);

  useEffect(() => {
    let cancelled = false;
    void loadMaplibre()
      .then((ml) => {
        if (cancelled || !box.current || mapRef.current) return;
        const map = createSgMap(ml, box.current, { interactive: true, zoom: 11.6 });
        if (!map) return setMapFailed(true);
        map.addControl(new ml.NavigationControl({ showCompass: false }), "bottom-right");
        mapRef.current = map;
        setReady(true);
      })
      .catch(() => setMapFailed(true));
    return () => {
      cancelled = true;
      markers.current.forEach((m) => m.remove());
      markers.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !points.length) return;
    let cancelled = false;
    void loadMaplibre().then((ml) => {
      if (cancelled) return;
      markers.current.forEach((m) => m.remove());
      markers.current = points.map((f) =>
        new ml.Marker({ element: markerEl(f, facilityHealth(f, devByFac.get(f.id) ?? []), () => setSel(f.id)) }).setLngLat([f.coordinates!.lng, f.coordinates!.lat]).addTo(map),
      );
      if (markers.current.length && !map.getCanvas().dataset.fitted) {
        const b = new ml.LngLatBounds();
        points.forEach((f) => b.extend([f.coordinates!.lng, f.coordinates!.lat]));
        map.fitBounds(b, { padding: 40, maxZoom: 14, duration: 0 });
        map.getCanvas().dataset.fitted = "1";
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ready, points, devByFac]);

  useEffect(() => {
    for (const m of markers.current) {
      const el = m.getElement();
      const on = el.dataset.facility === sel;
      el.style.outline = on ? "2px solid #EDEDEF" : "none";
      el.style.outlineOffset = "3px";
      el.style.zIndex = on ? "3" : "";
    }
    const f = sel ? data?.catalog.facilityById.get(sel) : undefined;
    if (f?.coordinates && mapRef.current) mapRef.current.easeTo({ center: [f.coordinates.lng, f.coordinates.lat], duration: 400 });
  }, [sel, data?.catalog]);

  const selected = sel && data ? data.catalog.facilityById.get(sel) : undefined;
  return (
    <section className="card" aria-labelledby="cc-map-h">
      <div className="ch">
        <div className="row" style={sx("gap:10px;flex-wrap:wrap")}>
          <h2 className="ct" id="cc-map-h" style={{ margin: 0 }}>
            Mapa obiektów
          </h2>
          <span className="tag tm">Dane z systemu</span>
          <span className="dim" style={sx("font-size:12px")}>
            Lublin · {points.length} obiektów
          </span>
        </div>
        <div className="row" style={sx("gap:12px;flex-wrap:wrap;font-size:11.5px;color:#A1A1AA")} aria-label="Legenda mapy">
          {(["POOL", "PITCH", "HALL"] as const).map((k) => (
            <span key={k} className="row" style={sx("gap:5px")}>
              <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: "50%", background: KIND_COLOR[k], display: "inline-block" }} />
              {KIND_LABEL[k]}
            </span>
          ))}
          <span className="row" style={sx("gap:5px")}>
            <span aria-hidden="true" style={{ width: 11, height: 11, borderRadius: "50%", border: "2px solid #EDEDEF", display: "inline-block" }} />
            Pilotaż
          </span>
          <span className="row" style={sx("gap:5px")}>
            <span aria-hidden="true" style={{ width: 11, height: 11, borderRadius: "50%", boxShadow: "0 0 0 3px #F0636366", display: "inline-block" }} />
            Urządzenie offline
          </span>
        </div>
      </div>
      <div style={sx("position:relative;height:440px;background:#0C0C0E;border-radius:0 0 8px 8px;overflow:hidden")}>
        <div ref={box} style={sx("position:absolute;inset:0")} aria-label="Mapa obiektów sportowych Lublina" role="region" />
        {(loading || mapFailed) && (
          <div role="status" style={sx("position:absolute;left:12px;bottom:12px;font-size:12px;color:#8A8A93")}>
            {mapFailed ? "Mapa niedostępna w tej przeglądarce (brak WebGL)." : "Ładowanie obiektów…"}
          </div>
        )}
        {selected && data && <SidePanel f={selected} data={data} onClose={() => setSel("")} />}
      </div>
    </section>
  );
}
