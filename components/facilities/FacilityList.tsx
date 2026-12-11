"use client";

import Link from "next/link";
import { useState } from "react";
import { FACILITY_KIND_LABEL, formatDuration, formatPrice, getApi, OSM_ATTRIBUTION, plural, SPORT_LABEL, userMessage, type Device, type Facility, type FacilityStatus } from "@/lib/client";
import { loadCatalog, type Catalog } from "@/lib/client/catalog";
import { useQuery } from "@/lib/client/hooks";
import { Badge, FacilityStatusBadge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { SelectField, TextField } from "../ui/Field";
import { Notice } from "../ui/States";

/** Lista obiektów z konfiguracją i zmianą statusu (PATCH /admin/facilities/:id — tylko operator). */
export function FacilityList({ catalog, onChanged }: { catalog: Catalog; onChanged: () => void }) {
  const devices = useQuery(() => getApi().devices(), []);
  const hasOsm = catalog.facilities.some((f) => f.origin.source === "OSM");
  return (
    <>
      <ul className="space-y-4">
        {catalog.facilities.map((f) => (
          <li key={f.id}>
            <FacilityCard facility={f} schoolName={catalog.schoolById.get(f.schoolId)?.name} devices={(devices.data?.items ?? []).filter((d) => d.facilityId === f.id)} onChanged={onChanged} />
          </li>
        ))}
      </ul>
      {/* ODbL: nazwy, adresy i położenie obiektów z importu OSM wymagają atrybucji tam, gdzie są pokazywane. */}
      {hasOsm && (
        <p className="mt-4 text-sm text-ink-muted">
          Obiekty oznaczone „OSM”: dane{" "}
          <a href={OSM_ATTRIBUTION.url} target="_blank" rel="noopener noreferrer" className="font-medium text-brand hover:underline">
            {OSM_ATTRIBUTION.label}
          </a>{" "}
          ({OSM_ATTRIBUTION.licence}); godziny i ceny to dane demonstracyjne.
        </p>
      )}
    </>
  );
}

function FacilityCard({ facility: f, schoolName, devices, onChanged }: { facility: Facility; schoolName?: string; devices: Device[]; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState<FacilityStatus>(f.status);
  const [reason, setReason] = useState(f.statusReason ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function save() {
    setPending(true);
    setError(null);
    try {
      await getApi().admin.updateFacility(f.id, { status, statusReason: status === "ACTIVE" ? null : reason.trim() || null });
      await loadCatalog(true);
      setEditing(false);
      onChanged();
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="overflow-hidden" data-testid={`facility-config-${f.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">{FACILITY_KIND_LABEL[f.kind as keyof typeof FACILITY_KIND_LABEL] ?? f.kind}</Badge>
            <FacilityStatusBadge status={f.status} />
            {f.rules.requiresStaff && <Badge tone="info">Wymagany nadzór</Badge>}
            {f.rules.bookingMode === "GROUPS_ONLY" && <Badge tone="info">Tylko grupy</Badge>}
            {f.origin.source === "OSM" && <Badge tone="neutral">OSM</Badge>}
          </div>
          <h2 className="mt-1.5 font-semibold">{f.name}</h2>
          <p className="text-sm text-ink-muted">
            {schoolName ?? f.schoolId} · {f.addressLabel}
            {f.statusReason && ` · ${f.statusReason}`}
          </p>
        </div>
        {!editing && (
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
            Zmień status
          </Button>
        )}
      </div>

      {editing && (
        <div className="space-y-3 border-t border-line bg-canvas/60 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField
              label="Status"
              value={status}
              onChange={(e) => setStatus(e.target.value as FacilityStatus)}
              options={[
                { value: "ACTIVE", label: "Czynny — widoczny dla mieszkańców" },
                { value: "MAINTENANCE", label: "Serwis — tymczasowo niedostępny" },
                { value: "DISABLED", label: "Wyłączony" },
              ]}
            />
            {status !== "ACTIVE" && <TextField label="Powód (widoczny dla mieszkańców)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />}
          </div>
          {error ? <Notice tone="danger">{userMessage(error)}</Notice> : null}
          <div className="flex gap-2">
            <Button size="sm" onClick={save} loading={pending}>
              Zapisz
            </Button>
            <Button size="sm" variant="ghost" onClick={() => (setEditing(false), setStatus(f.status), setError(null))} disabled={pending}>
              Anuluj
            </Button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto border-t border-line">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-sunken text-left text-ink-muted">
            <tr>
              <th className="px-4 py-2 font-medium">Zasób</th>
              <th className="px-4 py-2 font-medium">Rezerwacja</th>
              <th className="px-4 py-2 font-medium">Termin</th>
              <th className="px-4 py-2 font-medium">Cena</th>
              <th className="px-4 py-2 font-medium">Dyscypliny</th>
            </tr>
          </thead>
          <tbody>
            {f.resources.map((r) => (
              <tr key={r.id} className="border-t border-line">
                <td className="px-4 py-2 font-medium">{r.name}</td>
                <td className="px-4 py-2">{r.mode === "CAPACITY" ? `na miejsca, ${plural(r.capacity, "miejsce", "miejsca", "miejsc")}` : `na wyłączność, do ${r.capacity} os.`}</td>
                <td className="px-4 py-2">
                  {formatDuration(r.durationMinutes)}
                  {f.rules.bufferMinutes ? ` + ${f.rules.bufferMinutes} min przerwy` : ""}
                </td>
                <td className="px-4 py-2 tabular">{r.priceGrossGrosze ? `${formatPrice(r.priceGrossGrosze)}${r.mode === "CAPACITY" ? " / os." : ""}` : "bezpłatnie"}</td>
                <td className="px-4 py-2 text-ink-muted">{r.sports.map((s) => SPORT_LABEL[s] ?? s).join(", ")}</td>
              </tr>
            ))}
            {f.resources.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-3 text-ink-muted">
                  Brak zasobów — obiektu nie można aktywować.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="border-t border-line px-4 py-3 text-sm text-ink-muted">
        Strefy: {f.zones.map((z) => z.name).join(", ")} · Urządzenia: {devices.length ? devices.map((d) => `${d.name ?? d.id}${d.online ? "" : " (offline)"}`).join(", ") : "brak"}
        {" · "}
        <Link href="/operator/schedule" className="font-medium text-brand hover:underline">
          Harmonogram
        </Link>
        {" · "}
        <Link href={`/operator/facilities/${encodeURIComponent(f.id)}/photos`} className="font-medium text-brand hover:underline" data-testid="facility-photos-link">
          Zdjęcia
        </Link>
      </div>
    </Card>
  );
}
