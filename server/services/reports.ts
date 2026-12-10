/**
 * Raport zbiorczy (operator / gmina / szkoła — własne obiekty). Agregacja w SQL, nie w przeglądarce.
 * Dane syntetyczne — odpowiedź ma dataSource=SYNTHETIC_DEMO.
 */
import { Prisma, type User } from "@prisma/client";
import type { FacilityDaySummary, ReportSummaryResponse } from "@/lib/contracts/api";
import { prisma } from "../db";
import { err } from "../errors";

const MAX_DAYS = 120;

export async function reportSummary(
  user: User,
  q: { from: string; to: string; facilityId?: string },
): Promise<ReportSummaryResponse> {
  const from = new Date(q.from);
  const to = new Date(q.to);
  if (to <= from) throw err.validation("'to' musi być po 'from'");
  if (to.getTime() - from.getTime() > MAX_DAYS * 86_400_000) throw err.validation(`Zakres max ${MAX_DAYS} dni`);

  let facilityIds: string[] | null = q.facilityId ? [q.facilityId] : null;
  if (user.role === "SCHOOL") {
    if (!user.schoolId) throw err.forbidden();
    const own = await prisma.facility.findMany({ where: { schoolId: user.schoolId }, select: { id: true } });
    const ownIds = own.map((f) => f.id);
    facilityIds = facilityIds ? facilityIds.filter((id) => ownIds.includes(id)) : ownIds;
    if (q.facilityId && facilityIds.length === 0) throw err.forbidden();
  } else if (user.role !== "OPERATOR" && user.role !== "MUNICIPAL") {
    throw err.forbidden();
  }
  const facFilter = facilityIds ? Prisma.sql`AND r."facilityId" IN (${Prisma.join(facilityIds)})` : Prisma.empty;

  // Rezerwacje per obiekt per dzień lokalny. Dla CAPACITY minuty liczone raz na sesję (DISTINCT start).
  const bookingRows = await prisma.$queryRaw<
    {
      facilityId: string;
      date: string;
      bookings: bigint;
      ok: bigint;
      cancelled: bigint;
      expired: bigint;
      participants: bigint | null;
      revenue: bigint | null;
      refunded: bigint | null;
    }[]
  >`
    SELECT r."facilityId" AS "facilityId",
           to_char(b."startAt" AT TIME ZONE 'Europe/Warsaw', 'YYYY-MM-DD') AS "date",
           COUNT(*) AS "bookings",
           COUNT(*) FILTER (WHERE b.status IN ('CONFIRMED','COMPLETED')) AS "ok",
           COUNT(*) FILTER (WHERE b.status = 'CANCELLED') AS "cancelled",
           COUNT(*) FILTER (WHERE b.status = 'EXPIRED' OR (b.status = 'HOLD' AND b."holdExpiresAt" <= now())) AS "expired",
           SUM(b."partySize") FILTER (WHERE b.status IN ('CONFIRMED','COMPLETED')) AS "participants",
           SUM(COALESCE(pay.succeeded, 0))::bigint AS "revenue",
           SUM(COALESCE(pay.refunded, 0))::bigint AS "refunded"
    FROM "Booking" b
    JOIN "Resource" r ON r.id = b."resourceId"
    LEFT JOIN (
      SELECT "bookingId",
             SUM("amountGrosze") FILTER (WHERE status = 'SUCCEEDED') AS succeeded,
             SUM("amountGrosze") FILTER (WHERE status = 'REFUNDED') AS refunded
      FROM "Payment" GROUP BY "bookingId"
    ) pay ON pay."bookingId" = b.id
    WHERE b."startAt" >= ${from} AND b."startAt" < ${to} ${facFilter}
    GROUP BY r."facilityId", 2
  `;

  const bookedRows = await prisma.$queryRaw<{ facilityId: string; date: string; minutes: bigint }[]>`
    SELECT x."facilityId", x."date", SUM(x.minutes)::bigint AS minutes FROM (
      SELECT DISTINCT r."facilityId" AS "facilityId", b."resourceId", b."startAt",
             to_char(b."startAt" AT TIME ZONE 'Europe/Warsaw', 'YYYY-MM-DD') AS "date",
             EXTRACT(EPOCH FROM (b."endAt" - b."startAt"))/60 AS minutes
      FROM "Booking" b JOIN "Resource" r ON r.id = b."resourceId"
      WHERE b.status IN ('CONFIRMED','COMPLETED') AND b."startAt" >= ${from} AND b."startAt" < ${to} ${facFilter}
    ) x GROUP BY 1, 2
  `;

  const availRows = await prisma.$queryRaw<{ facilityId: string; date: string; minutes: number }[]>`
    SELECT r."facilityId" AS "facilityId",
           to_char(s."startAt" AT TIME ZONE 'Europe/Warsaw', 'YYYY-MM-DD') AS "date",
           SUM(EXTRACT(EPOCH FROM (LEAST(s."endAt", ${to}) - GREATEST(s."startAt", ${from})))/60)::float AS minutes
    FROM "ScheduleBlock" s JOIN "Resource" r ON r.id = s."resourceId"
    WHERE s.type = 'OPERATOR' AND s."startAt" < ${to} AND s."endAt" > ${from} ${facFilter}
    GROUP BY 1, 2
  `;

  const key = (f: string, d: string) => `${f}|${d}`;
  const map = new Map<string, FacilityDaySummary>();
  const get = (f: string, d: string) => {
    const k = key(f, d);
    let row = map.get(k);
    if (!row) {
      row = {
        facilityId: f,
        date: d,
        bookings: 0,
        completedOrConfirmed: 0,
        cancelled: 0,
        expired: 0,
        participants: 0,
        bookedMinutes: 0,
        availableMinutes: 0,
        revenueGrosze: 0,
        refundedGrosze: 0,
      };
      map.set(k, row);
    }
    return row;
  };
  for (const r of bookingRows) {
    const row = get(r.facilityId, r.date);
    row.bookings = Number(r.bookings);
    row.completedOrConfirmed = Number(r.ok);
    row.cancelled = Number(r.cancelled);
    row.expired = Number(r.expired);
    row.participants = Number(r.participants ?? 0);
    row.revenueGrosze = Number(r.revenue ?? 0);
    row.refundedGrosze = Number(r.refunded ?? 0);
  }
  for (const r of bookedRows) get(r.facilityId, r.date).bookedMinutes = Number(r.minutes);
  for (const r of availRows) get(r.facilityId, r.date).availableMinutes = Math.round(Number(r.minutes));

  const byFacilityDay = [...map.values()].sort((a, b) => a.date.localeCompare(b.date) || a.facilityId.localeCompare(b.facilityId));
  const sum = (k: keyof FacilityDaySummary) => byFacilityDay.reduce((s, r) => s + (r[k] as number), 0);

  const facWhere = facilityIds ? { facilityId: { in: facilityIds } } : {};
  const [unfulfilled, incidents] = await Promise.all([
    prisma.demandRequest.count({
      where: {
        status: "UNFULFILLED",
        earliestStart: { gte: from, lt: to },
        ...(facilityIds ? { preferredFacilityIds: { hasSome: facilityIds } } : {}),
      },
    }),
    prisma.event.count({
      where: {
        timestamp: { gte: from, lt: to },
        severity: { in: ["WARNING", "CRITICAL"] },
        deviceId: { not: null },
        ...facWhere,
      },
    }),
  ]);

  const booked = sum("bookedMinutes");
  const available = sum("availableMinutes");
  return {
    dataSource: "SYNTHETIC_DEMO",
    from: from.toISOString(),
    to: to.toISOString(),
    totals: {
      bookings: sum("bookings"),
      completedOrConfirmed: sum("completedOrConfirmed"),
      cancelled: sum("cancelled"),
      expired: sum("expired"),
      participants: sum("participants"),
      bookedMinutes: booked,
      availableMinutes: available,
      utilization: available > 0 ? Math.round((booked / available) * 1000) / 1000 : 0,
      revenueGrosze: sum("revenueGrosze"),
      refundedGrosze: sum("refundedGrosze"),
      unfulfilledRequests: unfulfilled,
      deviceIncidents: incidents,
    },
    byFacilityDay,
  };
}
