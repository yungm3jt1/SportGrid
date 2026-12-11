"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { formatDateTime, isApiError, type Facility } from "@/lib/client";
import { useQuery } from "@/lib/client/hooks";
import { PageHeader } from "../layout/StaffShell";
import { Badge } from "../ui/Badge";
import { Card, CardHeader } from "../ui/Card";
import { EmptyState, ErrorState, SkeletonList } from "../ui/States";
import { cn } from "../ui/cn";
import { AutomationsCard } from "./AutomationsCard";
import { CommandControl } from "./CommandControl";
import { controlApi, type ControlCommand, type ControlDeviceDetail, type ControlOutput } from "./controlApi";
import { DeviceConfigCard } from "./DeviceConfigCard";
import { EnergyCard } from "./EnergyCard";
import { ago, CommandStatusBadge, ConnectivityBadge, HardwareTag, reasonText, reportedLabel, reportedTone, timeSec } from "./shared";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="truncate text-sm tabular">{children}</dd>
    </div>
  );
}

/** Nagłówek łączności: wszystko z DeviceRuntime (heartbeat/poll zgłoszone przez płytkę), czas względem zegara serwera. */
function ConnectivityCard({ d, now }: { d: ControlDeviceDetail; now: number }) {
  const cfgOk = !!d.configVersion && d.configVersion === d.expectedConfigVersion;
  return (
    <Card>
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2" role="status" aria-live="polite" data-testid="connectivity">
          <ConnectivityBadge online={d.device.online} />
          <span className="text-sm text-ink-muted tabular">Ostatni heartbeat: {ago(d.lastHeartbeatAt, now)}</span>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Fact label="Ostatnie odpytanie (poll)">{ago(d.lastPollAt, now)}</Fact>
          <Fact label="Firmware">{d.firmwareVersion ?? "—"} {d.protocolVersion ? `(protokół v${d.protocolVersion})` : ""}</Fact>
          <Fact label="IP / RSSI">{d.ip ?? "—"} / {d.rssi != null ? `${d.rssi} dBm` : "—"}</Fact>
          <Fact label="Czas pracy">{d.uptimeS != null ? `${Math.floor(d.uptimeS / 60)} min` : "—"}</Fact>
        </dl>
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-ink-muted">Konfiguracja GPIO:</span>
          {cfgOk ? <Badge tone="ok">Konfiguracja zastosowana ({d.configVersion})</Badge> : <Badge tone="warn">Oczekuje na pobranie konfiguracji ({d.configVersion ?? "brak"} → {d.expectedConfigVersion})</Badge>}
        </p>
        {d.configError && (
          <p role="alert" className="rounded-md border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger">
            Błąd konfiguracji zgłoszony przez ESP32: {reasonText(d.configError)}
          </p>
        )}
      </div>
    </Card>
  );
}

/** Karta wyjścia: dwa ODDZIELNE pola — stan pinu zgłoszony przez ESP32 vs stan zweryfikowany czujnikiem. */
function OutputCard({ o, d, onChanged }: { o: ControlOutput; d: ControlDeviceDetail; onChanged: () => void }) {
  const online = d.device.online;
  const hasSensor = o.sensorGpio != null;
  return (
    <Card data-testid={`output-${o.key}`}>
      <CardHeader
        title={o.label}
        description={
          <span className="tabular">
            {o.kind === "LIGHT" ? "Oświetlenie (LED)" : "Zamek elektroniczny (serwo)"} · GPIO {o.gpio} · klucz <span className="font-mono">{o.key}</span>
          </span>
        }
        action={!o.enabled ? <Badge tone="neutral">Wyłączone</Badge> : undefined}
      />
      <div className="space-y-4 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <section aria-label="Stan wyjścia GPIO (zgłoszony przez ESP32)" className={cn("rounded-md border border-line p-3", !online && "opacity-70")}>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Stan wyjścia GPIO (zgłoszony przez ESP32)</p>
            <p className="mt-1" aria-live="polite" data-testid={`reported-${o.key}`}>
              <Badge tone={online ? reportedTone(o.reportedState) : "neutral"}>{reportedLabel(o)}</Badge>
              {!online && o.reportedState && <span className="ml-2 text-xs text-ink-muted">ostatnio zgłoszony</span>}
            </p>
            <p className="mt-1 text-xs text-ink-muted tabular">
              GPIO {o.gpio}
              {o.reportedLevel != null && ` · poziom ${o.reportedLevel}`}
              {o.reportedAt && ` · ${timeSec(o.reportedAt)}`}
            </p>
          </section>
          <section aria-label="Stan zweryfikowany czujnikiem" className="rounded-md border border-line p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Stan zweryfikowany czujnikiem</p>
            {hasSensor ? (
              <>
                <p className="mt-1" aria-live="polite">
                  {o.verifiedState ? <Badge tone={o.verifiedState === "ACTIVE" ? "warn" : "neutral"}>{o.verifiedState === "ACTIVE" ? "Aktywny (czujnik)" : "Nieaktywny (czujnik)"}</Badge> : <Badge tone="neutral">brak odczytu czujnika</Badge>}
                </p>
                <p className="mt-1 text-xs text-ink-muted tabular">
                  czujnik GPIO {o.sensorGpio}
                  {o.verifiedAt && ` · ${timeSec(o.verifiedAt)}`}
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-ink-muted" data-testid={`verified-${o.key}`}>
                niezweryfikowany (brak czujnika)
              </p>
            )}
          </section>
        </div>
        <p className="text-sm">
          <span className="text-ink-muted">Żądany stan: </span>
          {o.activeCommand ? <span className="font-medium">{o.activeCommand.desiredState} (w toku)</span> : o.desiredState ? <span>{o.desiredState}</span> : <span className="text-ink-muted">Brak polecenia w toku</span>}
        </p>
        <CommandControl output={o} online={online} recent={d.recentCommands} onChanged={onChanged} />
      </div>
    </Card>
  );
}

function sourceText(c: ControlCommand) {
  return c.source === "AUTOMATION" ? `Automatyzacja: ${c.automationName ?? c.automationId ?? "—"}` : `Ręcznie: ${c.actorName ?? c.actorId ?? "operator"}`;
}
function actionText(c: ControlCommand) {
  return c.action === "SET_OUTPUT" ? (c.desiredState === "ON" ? "Włącz" : "Wyłącz") : `Aktywuj serwo${c.durationMs ? ` (${c.durationMs / 1000} s)` : ""}`;
}

function CommandsTable({ items, empty }: { items: ControlCommand[]; empty: string }) {
  if (!items.length) return <p className="text-sm text-ink-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="text-left text-xs text-ink-muted">
          <tr>
            <th className="py-1 pr-3 font-medium">Czas</th>
            <th className="py-1 pr-3 font-medium">Wyjście</th>
            <th className="py-1 pr-3 font-medium">Polecenie</th>
            <th className="py-1 pr-3 font-medium">Źródło</th>
            <th className="py-1 pr-3 font-medium">Status</th>
            <th className="py-1 font-medium">Powód</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {items.map((c) => (
            <tr key={c.id}>
              <td className="py-1.5 pr-3 tabular">{formatDateTime(c.createdAt)}</td>
              <td className="py-1.5 pr-3">
                {c.outputKey} <span className="text-xs text-ink-muted">GPIO {c.gpio}</span>
              </td>
              <td className="py-1.5 pr-3">{actionText(c)}</td>
              <td className="py-1.5 pr-3">{sourceText(c)}</td>
              <td className="py-1.5 pr-3">
                <CommandStatusBadge command={c} short />
              </td>
              <td className="py-1.5 text-ink-muted">{c.reason ? reasonText(c.reason) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Szczegóły sterownika ESP32. Polling 1 s, gdy jakieś polecenie jest w toku, inaczej 2 s —
 * łączność i heartbeat mają być widoczne „na żywo”, a sukces dopiero po ACK z serwera.
 */
export function DeviceControlPanel({ deviceId, facilities }: { deviceId: string; facilities: Facility[] }) {
  const [busyPoll, setBusyPoll] = useState(false);
  const q = useQuery((signal) => controlApi.getDevice(deviceId, signal), [deviceId], { pollMs: busyPoll ? 1000 : 2000 });
  const d = q.data;
  useEffect(() => {
    if (d) setBusyPoll(d.pendingCommands.length > 0 || d.outputs.some((o) => o.activeCommand));
  }, [d]);
  const refetch = q.refetch;
  const onChanged = useCallback(() => void refetch(), [refetch]);

  if (q.loading) return <SkeletonList rows={4} label="Ładowanie urządzenia…" />;
  if (q.error && !d) {
    if (isApiError(q.error) && q.error.status === 404) return <EmptyState title="Nie znaleziono urządzenia" description={<Link href="/operator/devices" className="underline">Wróć do dyspozytorni</Link>} />;
    return <ErrorState error={q.error} onRetry={q.refetch} />;
  }
  if (!d) return null;
  const now = Date.parse(d.serverNow);

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/operator/devices" className="hover:underline">
            ← Dyspozytornia
          </Link>
        }
        title={d.device.name ?? d.device.id}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm">{d.device.id}</span>
            <HardwareTag firmwareVersion={d.firmwareVersion} />
            <span>
              {d.facilityName} · {d.zoneName}
            </span>
          </span>
        }
      />
      <div className="space-y-5">
        {q.error != null && (
          <p role="alert" className="rounded-md border border-warn/30 bg-warn-soft px-3 py-2 text-sm">
            Nie udało się odświeżyć danych — pokazuję ostatni znany stan z {timeSec(d.serverNow)}.
          </p>
        )}
        <ConnectivityCard d={d} now={now} />

        {!d.device.online && (
          <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger/30 bg-danger-soft p-4" data-testid="offline-box">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-0.5 size-5 shrink-0 fill-none stroke-danger stroke-2">
              <path d="M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
            <div className="text-sm">
              <p className="font-semibold text-danger">Brak komunikacji od {d.device.lastSeenAt ? formatDateTime(d.device.lastSeenAt) : "rejestracji"} — rzeczywisty stan wyjść nieznany</p>
              <p>Pokazane stany to ostatnio zgłoszone przez ESP32. Serwo jest zablokowane; polecenie LED wygaśnie, jeśli płytka nie wróci w ciągu 30 s.</p>
            </div>
          </div>
        )}

        {d.outputs.length === 0 ? (
          <EmptyState title="Brak wyjść" description="Dodaj wyjście LED lub serwo w sekcji Konfiguracja." />
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {d.outputs.map((o) => (
              <OutputCard key={o.id} o={o} d={d} onChanged={onChanged} />
            ))}
          </div>
        )}

        <Card>
          <CardHeader title="Polecenia w toku" description="REQUESTED = czeka na odpytanie przez ESP32; DELIVERED = pobrane, czeka na ACK." />
          <div className="p-4" aria-live="polite">
            <CommandsTable items={d.pendingCommands} empty="Brak poleceń w toku." />
          </div>
        </Card>

        <AutomationsCard automations={d.automations} outputs={d.outputs} serverNow={d.serverNow} onChanged={onChanged} />
        <EnergyCard deviceId={d.device.id} />

        <Card>
          <CardHeader title="Historia poleceń" description="Ostatnie 30 poleceń — każde zapisane w bazie wraz z wynikiem z ESP32." />
          <div className="p-4">
            <CommandsTable items={d.recentCommands} empty="Jeszcze nie wysłano żadnego polecenia." />
          </div>
        </Card>

        <DeviceConfigCard detail={d} facilities={facilities} onChanged={onChanged} />

        <p className="text-xs text-ink-muted">
          „Potwierdzone przez ESP32” oznacza, że płytka ustawiła pin i odczytała go z powrotem — nie jest to niezależny pomiar stanu lampy czy zamka. Niezależną weryfikację daje tylko skonfigurowany czujnik. Instalacja niskonapięciowa (demo) — nigdy 230 V.
        </p>
      </div>
    </>
  );
}
