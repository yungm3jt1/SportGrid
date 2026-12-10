"use client";

import { useState } from "react";
import { formatDateTime, getApi, type Device, type Event, type Facility, type Severity } from "@/lib/client";
import { useQuery } from "@/lib/client/hooks";
import { useSession } from "../auth/Session";
import { Button } from "../ui/Button";
import { Badge, DoorBadge, OnlineBadge, SeverityBadge } from "../ui/Badge";
import { Card, CardHeader } from "../ui/Card";
import { SelectField } from "../ui/Field";
import { EmptyState, ErrorState, SkeletonList } from "../ui/States";
import { cn } from "../ui/cn";

const KIND_LABEL: Record<string, string> = { LOCK: "Zamek", GATE: "Brama", TURNSTILE: "Kołowrót", LIGHT: "Oświetlenie", SENSOR: "Czujnik / licznik" };

function lastSeen(iso: string | null, now: number): string {
  if (!iso) return "nigdy";
  const s = Math.round((now - Date.parse(iso)) / 1000);
  if (s < 0) return formatDateTime(iso);
  if (s < 60) return `${s} s temu`;
  if (s < 3600) return `${Math.round(s / 60)} min temu`;
  if (s < 86400) return `${Math.round(s / 3600)} h temu`;
  return formatDateTime(iso);
}

export function DeviceCard({ device, facility, zoneName, now, grouped }: { device: Device; facility?: Facility; zoneName: string; now: number; grouped?: boolean }) {
  const lowBattery = device.batteryPercent != null && device.batteryPercent <= 20;
  const hasSensor = device.capabilities.includes("DOOR_SENSOR");
  return (
    <li
      className={cn("min-w-0 rounded-lg border bg-surface p-3.5 shadow-card", device.online ? "border-line" : "border-danger/40")}
      data-testid={`device-${device.id}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="line-clamp-2 font-medium leading-snug" title={device.name ?? device.id}>
            {device.name ?? device.id}
          </p>
          <p className="truncate text-sm text-ink-muted">{grouped ? `Strefa: ${zoneName}` : `${facility?.name ?? device.facilityId} · ${zoneName}`}</p>
        </div>
        <OnlineBadge online={device.online} />
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <Badge tone="neutral">{KIND_LABEL[device.kind] ?? device.kind}</Badge>
        {hasSensor ? <DoorBadge state={device.doorState} /> : <Badge tone="neutral">Bez czujnika drzwi</Badge>}
        {device.batteryPercent != null && <Badge tone={lowBattery ? "danger" : "neutral"}>{lowBattery ? `Niska bateria ${device.batteryPercent}%` : `Bateria ${device.batteryPercent}%`}</Badge>}
        <Badge tone={device.adapter === "HTTP_POLL" ? "info" : "neutral"}>{device.adapter === "HTTP_POLL" ? "Symulator / ESP32" : "Adapter mock"}</Badge>
      </div>
      <p className="mt-2 text-xs text-ink-muted">Ostatni kontakt: {lastSeen(device.lastSeenAt, now)}</p>
    </li>
  );
}

/** Pasek stanu floty urządzeń — liczby z bieżącej odpowiedzi GET /devices. */
function DeviceSummary({ devices }: { devices: Device[] }) {
  const stats = [
    { label: "Online", value: devices.filter((d) => d.online).length, tone: "text-ok" },
    { label: "Offline", value: devices.filter((d) => !d.online).length, tone: "text-danger" },
    { label: "Niska bateria", value: devices.filter((d) => d.batteryPercent != null && d.batteryPercent <= 20).length, tone: "text-warn" },
    { label: "Drzwi otwarte (czujnik)", value: devices.filter((d) => d.capabilities.includes("DOOR_SENSOR") && d.doorState === "OPEN").length, tone: "text-warn" },
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4" data-testid="device-summary">
      {stats.map((s) => (
        <div key={s.label} className="bg-surface px-4 py-3">
          <dt className="text-sm text-ink-muted">{s.label}</dt>
          <dd className={cn("text-2xl font-semibold tabular", s.value ? s.tone : "text-ink")}>{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Panel urządzeń — polling z GET /devices. Przeglądarka nie steruje sprzętem. */
export function DevicesPanel({ facilities, pollMs = 5000, compact }: { facilities: Facility[]; pollMs?: number; compact?: boolean }) {
  const q = useQuery(() => getApi().devices(), [], { pollMs });
  const now = Date.now();
  const byId = new Map(facilities.map((f) => [f.id, f]));
  const zone = (d: Device) => byId.get(d.facilityId)?.zones.find((z) => z.id === d.zoneId)?.name ?? d.zoneId;
  const items = [...(q.data?.items ?? [])].sort((a, b) => Number(a.online) - Number(b.online) || a.facilityId.localeCompare(b.facilityId));
  const shown = compact ? items.filter((d) => !d.online || (d.batteryPercent != null && d.batteryPercent <= 20)) : items;

  return (
    <Card>
      <CardHeader
        title="Urządzenia"
        description={q.data ? `${items.filter((d) => d.online).length} z ${items.length} online · odświeżanie co ${pollMs / 1000} s` : undefined}
      />
      <div className="p-4">
        {q.loading ? (
          <SkeletonList rows={3} label="Ładowanie urządzeń…" />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={q.refetch} />
        ) : compact ? (
          shown.length === 0 ? (
            <p className="text-sm text-ink-muted">Wszystkie urządzenia online, bez alertów baterii.</p>
          ) : (
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {shown.map((d) => (
                <DeviceCard key={d.id} device={d} facility={byId.get(d.facilityId)} zoneName={zone(d)} now={now} />
              ))}
            </ul>
          )
        ) : (
          <div className="space-y-5">
            <DeviceSummary devices={items} />
            {facilities
              .filter((f) => items.some((d) => d.facilityId === f.id))
              .map((f) => {
                const fd = items.filter((d) => d.facilityId === f.id);
                const off = fd.filter((d) => !d.online).length;
                return (
                  <section key={f.id} aria-label={f.name}>
                    <h3 className="mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold">
                      {f.name}
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", off ? "bg-danger-soft text-danger" : "bg-ok-soft text-ok")}>
                        {off ? `${off} offline` : "wszystkie online"}
                      </span>
                    </h3>
                    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {fd.map((d) => (
                        <DeviceCard key={d.id} device={d} facility={f} zoneName={zone(d)} now={now} grouped />
                      ))}
                    </ul>
                  </section>
                );
              })}
          </div>
        )}
      </div>
    </Card>
  );
}

/** Dziennik zdarzeń (GET /events) z filtrami; polling. Metadane bez sekretów (gwarancja backendu). */
export function EventsPanel({ facilities, pollMs = 5000, limit = 100, compact }: { facilities: Facility[]; pollMs?: number; limit?: number; compact?: boolean }) {
  const [facilityId, setFacilityId] = useState("");
  const [severity, setSeverity] = useState<"" | Severity>("");
  const q = useQuery(() => getApi().events({ facilityId: facilityId || undefined, severity: severity || undefined, limit }), [facilityId, severity, limit], { pollMs });
  const { serverNow } = useSession();
  const [visible, setVisible] = useState(25);
  const byId = new Map(facilities.map((f) => [f.id, f]));
  // seed zawiera zdarzenia z przyszłymi znacznikami (np. płatności rezerwacji naprzód) — pokazujemy tylko to, co już się wydarzyło
  const nowIso = new Date(serverNow() + 60_000).toISOString();
  const items: Event[] = (q.data?.items ?? []).filter((e) => e.timestamp <= nowIso && (!compact || e.severity !== "INFO"));
  const cap = compact ? 6 : visible;

  return (
    <Card>
      <CardHeader title={compact ? "Ostatnie alerty" : "Dziennik zdarzeń"} description={`Odświeżanie co ${pollMs / 1000} s`} />
      {!compact && (
        <div className="grid grid-cols-1 gap-3 border-b border-line p-4 sm:grid-cols-2">
          <SelectField
            label="Obiekt"
            value={facilityId}
            onChange={(e) => setFacilityId(e.target.value)}
            options={[{ value: "", label: "Wszystkie obiekty" }, ...facilities.map((f) => ({ value: f.id, label: f.name }))]}
          />
          <SelectField
            label="Waga"
            value={severity}
            onChange={(e) => setSeverity(e.target.value as "" | Severity)}
            options={[
              { value: "", label: "Wszystkie" },
              { value: "CRITICAL", label: "Krytyczne" },
              { value: "WARNING", label: "Ostrzeżenia" },
              { value: "INFO", label: "Informacyjne" },
            ]}
          />
        </div>
      )}
      <div className="p-4">
        {q.loading ? (
          <SkeletonList rows={4} label="Ładowanie zdarzeń…" />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={q.refetch} />
        ) : items.length === 0 ? (
          <EmptyState title="Brak zdarzeń" description="Nic nie pasuje do wybranych filtrów." />
        ) : (
          <ol className="divide-y divide-line" aria-label="Zdarzenia, najnowsze pierwsze">
            {items.slice(0, cap).map((e) => (
              <li key={e.id} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-start sm:gap-3">
                <div className="flex shrink-0 items-center gap-2 sm:w-44 sm:flex-col sm:items-start sm:gap-1">
                  <SeverityBadge severity={e.severity} />
                  <time className="text-xs tabular text-ink-muted" dateTime={e.timestamp}>
                    {formatDateTime(e.timestamp)}
                  </time>
                </div>
                <div className="min-w-0">
                  <p className="text-[15px]">{e.message}</p>
                  <p className="text-xs text-ink-muted">
                    {byId.get(e.facilityId)?.name ?? e.facilityId}
                    {e.deviceId && ` · ${e.deviceId}`}
                    {e.bookingId && ` · rezerwacja ${e.bookingId}`}
                    {e.metadata?.simulated === true && " · symulacja"}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
        {!compact && items.length > cap && (
          <Button variant="secondary" size="sm" className="mt-2" onClick={() => setVisible((v) => v + 25)}>
            Pokaż więcej ({items.length - cap})
          </Button>
        )}
      </div>
    </Card>
  );
}
