"use client";

import Link from "next/link";
import { useQuery } from "@/lib/client/hooks";
import { Badge } from "../ui/Badge";
import { Card, CardHeader } from "../ui/Card";
import { EmptyState, ErrorState, SkeletonList } from "../ui/States";
import { cn } from "../ui/cn";
import { controlApi } from "./controlApi";
import { ago, ConnectivityBadge, HardwareTag, reportedLabel, reportedTone } from "./shared";

/**
 * Lista sterowników ESP32 (GET /control/devices). Celowo BEZ przycisków poleceń —
 * sterowanie odbywa się wyłącznie w szczegółach urządzenia, gdzie widać przebieg i potwierdzenie.
 */
export function ControlDeviceList({ pollMs = 3000 }: { pollMs?: number }) {
  const q = useQuery((signal) => controlApi.listDevices(undefined, signal), [], { pollMs });
  const serverNow = q.data ? Date.parse(q.data.serverNow) : Date.now();
  const items = q.data?.items ?? [];

  return (
    <Card>
      <CardHeader
        title="Sterowanie ESP32"
        description={q.data ? `${items.filter((d) => d.device.online).length} z ${items.length} online · odświeżanie co ${pollMs / 1000} s` : undefined}
        action={
          <Link href="/operator/devices/register" className="inline-flex h-8 items-center rounded-md bg-brand px-3 text-sm font-medium text-white hover:bg-brand-hover">
            Zarejestruj ESP32
          </Link>
        }
      />
      <div className="p-4">
        {q.loading ? (
          <SkeletonList rows={2} label="Ładowanie sterowników ESP32…" />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={q.refetch} />
        ) : items.length === 0 ? (
          <EmptyState title="Brak zarejestrowanych ESP32" description="Zarejestruj płytkę, aby sterować oświetleniem (LED) i zamkiem (serwo) z panelu." />
        ) : (
          <ul className="divide-y divide-line" aria-label="Sterowniki ESP32">
            {items.map((d) => (
              <li key={d.device.id} data-testid={`control-device-${d.device.id}`}>
                <Link href={`/operator/devices/${encodeURIComponent(d.device.id)}`} className="flex flex-col gap-2 py-3 hover:bg-sunken sm:flex-row sm:items-center sm:justify-between sm:px-2">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {d.device.name ?? d.device.id}
                      <HardwareTag firmwareVersion={d.firmwareVersion} />
                      <span className="font-mono text-xs text-ink-muted">{d.device.id}</span>
                    </p>
                    <p className="text-sm text-ink-muted">
                      {d.facilityName} · {d.zoneName}
                    </p>
                    <p className="text-xs text-ink-muted tabular">Ostatni heartbeat: {ago(d.lastHeartbeatAt, serverNow)}</p>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <ConnectivityBadge online={d.device.online} />
                    {d.outputs.map((o) => (
                      <Badge key={o.id} wrap tone={d.device.online ? reportedTone(o.reportedState) : "neutral"} className={cn(!d.device.online && "opacity-70")}>
                        {o.key} (GPIO {o.gpio}): {reportedLabel(o)}
                        {!d.device.online && " · ostatnio zgłoszony"}
                      </Badge>
                    ))}
                    {d.pendingCount > 0 && <Badge tone="info">Polecenia w toku: {d.pendingCount}</Badge>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-ink-muted">Stany wyjść są zgłaszane przez ESP32 (odczyt pinu GPIO) — nie są pomiarem stanu fizycznego urządzenia.</p>
      </div>
    </Card>
  );
}
