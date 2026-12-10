/** Mapowanie rekordów Prisma -> DTO kontraktu (bez sekretów: tokenHash, codeHash, codeCiphertext). */
import type * as P from "@prisma/client";
import type * as C from "@/lib/contracts/domain";
import { config } from "./config";

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export function toUser(u: P.User): C.User {
  return { id: u.id, role: u.role, displayName: u.displayName, schoolId: u.schoolId, groupId: u.groupId };
}

export function toSchool(s: P.School): C.School {
  return {
    id: s.id,
    name: s.name,
    shortName: s.shortName,
    district: s.district,
    addressLabel: s.addressLabel,
    rules: s.rules as unknown as C.SchoolRules,
  };
}

export function toResource(r: P.Resource): C.Resource {
  return {
    id: r.id,
    facilityId: r.facilityId,
    name: r.name,
    mode: r.mode,
    capacity: r.capacity,
    priceGrossGrosze: r.priceGrossGrosze,
    durationMinutes: r.durationMinutes,
    requiredZoneIds: r.requiredZoneIds,
    sports: r.sports as C.Sport[],
  };
}

export function toFacility(f: P.Facility & { resources: P.Resource[]; zones: P.Zone[] }): C.Facility {
  return {
    id: f.id,
    schoolId: f.schoolId,
    name: f.name,
    kind: f.kind,
    status: f.status,
    statusReason: f.statusReason,
    addressLabel: f.addressLabel,
    coordinates: f.lat != null && f.lng != null ? { lat: f.lat, lng: f.lng } : null,
    timezone: "Europe/Warsaw",
    rules: {
      maxPeople: f.maxPeople,
      requiresStaff: f.requiresStaff,
      bufferMinutes: f.bufferMinutes,
      bookingMode: f.bookingMode,
    },
    accessibility: f.accessibility as Record<string, boolean | string>,
    resources: [...f.resources].sort((a, b) => a.id.localeCompare(b.id)).map(toResource),
    zones: [...f.zones].sort((a, b) => a.id.localeCompare(b.id)).map((z) => ({ id: z.id, name: z.name })),
  };
}

export function toBlock(b: P.ScheduleBlock): C.ScheduleBlock {
  return {
    id: b.id,
    resourceId: b.resourceId,
    startAt: b.startAt.toISOString(),
    endAt: b.endAt.toISOString(),
    type: b.type,
    reason: b.reason,
  };
}

/**
 * Efektywny status: HOLD po terminie raportujemy jako EXPIRED nawet zanim zapis lazy expiry nastąpi.
 * anonymize=true ukrywa właściciela (szkoła widzi tylko obłożenie, nie mieszkańców).
 */
export function toBooking(b: P.Booking, opts: { now: Date; anonymize?: boolean }): C.Booking {
  const status: C.BookingStatus =
    b.status === "HOLD" && b.holdExpiresAt && b.holdExpiresAt <= opts.now ? "EXPIRED" : b.status;
  return {
    id: b.id,
    userId: opts.anonymize ? "anonymized" : b.userId,
    resourceId: b.resourceId,
    startAt: b.startAt.toISOString(),
    endAt: b.endAt.toISOString(),
    partySize: b.partySize,
    amountGrosze: b.amountGrosze,
    status,
    holdExpiresAt: iso(b.holdExpiresAt),
    createdAt: b.createdAt.toISOString(),
    groupId: opts.anonymize ? null : b.groupId,
    cancelReason: b.cancelReason,
  };
}

export function isDeviceOnline(d: P.Device, now: Date): boolean {
  if (d.adapter === "VIRTUAL") return !d.simulatedFault;
  if (!d.lastSeenAt) return false;
  return now.getTime() - d.lastSeenAt.getTime() <= config.deviceOfflineAfterMs;
}

export function toDevice(d: P.Device, now: Date): C.Device {
  return {
    id: d.id,
    facilityId: d.facilityId,
    zoneId: d.zoneId,
    kind: d.kind,
    online: isDeviceOnline(d, now),
    batteryPercent: d.batteryPercent,
    lastSeenAt: d.adapter === "VIRTUAL" && !d.simulatedFault ? now.toISOString() : iso(d.lastSeenAt),
    doorState: d.doorState,
    capabilities: d.capabilities,
    name: d.name,
    adapter: d.adapter,
  };
}

export function toEvent(e: P.Event): C.Event {
  return {
    id: e.id,
    facilityId: e.facilityId,
    type: e.type,
    severity: e.severity,
    timestamp: e.timestamp.toISOString(),
    actorId: e.actorId,
    bookingId: e.bookingId,
    deviceId: e.deviceId,
    message: e.message,
    metadata: (e.metadata ?? {}) as Record<string, unknown>,
  };
}

export function toDemand(r: P.DemandRequest): C.DemandRequest {
  return {
    id: r.id,
    requestedSport: r.requestedSport as C.Sport,
    earliestStart: r.earliestStart.toISOString(),
    latestEnd: r.latestEnd.toISOString(),
    durationMinutes: r.durationMinutes,
    partySize: r.partySize,
    preferredFacilityIds: r.preferredFacilityIds,
    maxPriceGrosze: r.maxPriceGrosze,
    flexibilityMinutes: r.flexibilityMinutes,
    createdAt: r.createdAt.toISOString(),
    userId: r.userId,
    groupId: r.groupId,
    status: r.status,
    unfulfilledReason: r.unfulfilledReason,
  };
}

export function toGroup(g: P.SportsGroup): C.SportsGroup {
  return { id: g.id, name: g.name, sport: g.sport as C.Sport, size: g.size, leaderId: g.leaderId };
}
