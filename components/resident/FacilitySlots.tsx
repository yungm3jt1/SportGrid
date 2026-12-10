"use client";

import Link from "next/link";
import { useEffect } from "react";
import { FACILITY_KIND_LABEL, formatPrice, formatRange, formatTime, getApi, plural, SPORT_LABEL, type Facility, type School, type Slot, type User } from "@/lib/client";
import { useQuery } from "@/lib/client/hooks";
import { Badge, FacilityStatusBadge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/States";
import { cn } from "../ui/cn";
import type { SlotChoice } from "./BookingSheet";

/** Czy mieszkaniec może rezerwować w tym obiekcie (reguły widoczne w UI; serwer i tak egzekwuje). */
export function bookingBlocker(f: Facility, user: User, partySize: number): string | null {
  if (f.status !== "ACTIVE") return f.statusReason ?? "Obiekt jest chwilowo niedostępny.";
  if (f.rules.bookingMode === "GROUPS_ONLY" && !user.groupId) return "Tylko dla zarejestrowanych grup sportowych.";
  if (partySize > Math.max(...f.resources.map((r) => r.capacity))) return `Za duża grupa — maks. ${Math.max(...f.resources.map((r) => r.capacity))} os.`;
  return null;
}

export function accessibilityLabels(f: Facility): string[] {
  const a = f.accessibility ?? {};
  const out: string[] = [];
  if (a.stepFreeAccess === true) out.push("Wejście bez schodów");
  if (a.stepFreeAccess === false) out.push("Wejście ze schodami");
  if (a.accessibleToilet === true) out.push("Toaleta dla OzN");
  if (a.elevator === true) out.push("Winda");
  return out;
}

/** Karta obiektu z wolnymi terminami w danym zakresie (GET /availability). */
export function FacilitySlots({
  facility,
  school,
  user,
  from,
  to,
  partySize,
  reloadKey,
  onPick,
  limit,
  showDetailsLink = true,
  onCount,
}: {
  facility: Facility;
  school?: School;
  user: User;
  from: string;
  to: string;
  partySize: number;
  reloadKey: number;
  onPick: (c: SlotChoice) => void;
  limit?: number;
  showDetailsLink?: boolean;
  /** liczba wolnych terminów (null = obiekt niedostępny dla użytkownika) — do pustego stanu listy */
  onCount?: (facilityId: string, n: number | null) => void;
}) {
  const blocker = bookingBlocker(facility, user, partySize);
  const q = useQuery((signal) => getApi().availability({ facilityId: facility.id, from, to, partySize }, signal), [facility.id, from, to, partySize, reloadKey], {
    enabled: !blocker,
  });
  const slots = q.data?.items ?? [];
  const count = blocker ? null : q.data ? slots.length : undefined;
  useEffect(() => {
    if (count !== undefined) onCount?.(facility.id, count);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, facility.id]);
  const shown = limit ? slots.slice(0, limit) : slots;
  const minPrice = Math.min(...facility.resources.map((r) => r.priceGrossGrosze));
  const sports = [...new Set(facility.resources.flatMap((r) => r.sports))];

  return (
    <Card className="overflow-hidden" data-testid={`facility-${facility.id}`}>
      <div className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="brand">{FACILITY_KIND_LABEL[facility.kind]}</Badge>
              {facility.status !== "ACTIVE" && <FacilityStatusBadge status={facility.status} />}
              {facility.rules.bookingMode === "GROUPS_ONLY" && <Badge tone="info">Tylko grupy</Badge>}
            </div>
            <h2 className="mt-1.5 text-base font-semibold leading-snug">{facility.name}</h2>
            <p className="text-sm text-ink-muted">
              {facility.addressLabel}
              {school && ` · ${school.district}`}
            </p>
          </div>
          <p className="text-right text-sm">
            <span className="block font-semibold text-ink">{minPrice === 0 ? "Bezpłatnie" : `od ${formatPrice(minPrice)}`}</span>
            <span className="text-ink-muted">{facility.resources[0]?.mode === "CAPACITY" ? "za osobę" : "za termin"}</span>
          </p>
        </div>
        <p className="mt-2 text-sm text-ink-muted">
          {sports.map((s) => SPORT_LABEL[s] ?? s).join(" · ")}
          {accessibilityLabels(facility).length > 0 && <> · {accessibilityLabels(facility).join(" · ")}</>}
        </p>
      </div>

      <div className="border-t border-line bg-canvas/60 px-4 py-3">
        {blocker ? (
          <p className="text-sm text-ink-muted">{blocker}</p>
        ) : q.loading ? (
          <div className="flex gap-2" role="status" aria-label="Ładowanie terminów">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-11 w-24" />
            ))}
          </div>
        ) : q.error ? (
          <p className="text-sm text-danger">
            Nie udało się pobrać terminów.{" "}
            <button type="button" className="font-medium underline" onClick={q.refetch}>
              Spróbuj ponownie
            </button>
          </p>
        ) : slots.length === 0 ? (
          <p className="text-sm text-ink-muted">Brak wolnych terminów w wybranym dniu dla {partySize} os.</p>
        ) : (
          <>
            <p className="mb-2 text-sm text-ink-muted">
              Wolne terminy ({slots.length}) — wybierz, aby zarezerwować:
            </p>
            <ul className="flex flex-wrap gap-2">
              {shown.map((s) => (
                <li key={`${s.resourceId}-${s.startAt}`}>
                  <SlotButton slot={s} facility={facility} onClick={() => onPick(toChoice(facility, s, partySize))} />
                </li>
              ))}
            </ul>
          </>
        )}
        {showDetailsLink && (
          <Link href={`/app/facility/${facility.id}`} className="mt-3 inline-block text-sm font-medium text-brand hover:underline">
            {limit && slots.length > limit ? `Wszystkie terminy i szczegóły (${slots.length})` : "Szczegóły obiektu i zasady"}
          </Link>
        )}
      </div>
    </Card>
  );
}

function toChoice(facility: Facility, slot: Slot, partySize: number): SlotChoice {
  const resource = facility.resources.find((r) => r.id === slot.resourceId)!;
  return { facility, resource, slot, partySize };
}

function SlotButton({ slot, facility, onClick }: { slot: Slot; facility: Facility; onClick: () => void }) {
  const resource = facility.resources.find((r) => r.id === slot.resourceId);
  const multi = facility.resources.length > 1;
  const capacity = resource?.mode === "CAPACITY";
  const low = capacity && resource && slot.remainingCapacity <= Math.max(2, Math.round(resource.capacity * 0.2));
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="slot"
      data-resource-id={slot.resourceId}
      data-start-at={slot.startAt}
      data-end-at={slot.endAt}
      aria-label={`${formatRange(slot.startAt, slot.endAt)}${multi && resource ? `, ${resource.name}` : ""}, ${formatPrice(slot.priceGrosze)}${capacity ? `, wolnych miejsc ${slot.remainingCapacity}` : ""}`}
      className={cn(
        "flex min-h-11 flex-col items-start rounded-md border border-line-strong bg-surface px-3 py-1.5 text-left transition-colors",
        "hover:border-brand hover:bg-brand-soft",
      )}
    >
      <span className="tabular text-[15px] font-semibold">{formatTime(slot.startAt)}</span>
      <span className="text-xs text-ink-muted">
        {multi && resource ? resource.name.replace(/^Sala /, "") : formatRange(slot.startAt, slot.endAt)}
        {capacity && <span className={cn(low && "font-medium text-warn")}> · {plural(slot.remainingCapacity, "miejsce", "miejsca", "miejsc")}</span>}
      </span>
    </button>
  );
}
