import type { User } from "@prisma/client";
import type * as C from "@/lib/contracts/domain";
import { prisma } from "../db";
import { clockMode } from "../clock";
import { warsawToUtc } from "../time";
import { err } from "../errors";
import { toDemand, toDevice, toEvent, toFacility, toGroup, toSchool } from "../mappers";
import { VISIBLE_PHOTOS_INCLUDE } from "../domain/photos";

export async function listFacilities(q: { kind?: C.FacilityKind; schoolId?: string }): Promise<C.Facility[]> {
  const rows = await prisma.facility.findMany({
    where: { ...(q.kind ? { kind: q.kind } : {}), ...(q.schoolId ? { schoolId: q.schoolId } : {}) },
    // [v0.5] zdjęcia bez bytes — tylko do okładki (cover)
    include: { resources: true, zones: true, photos: VISIBLE_PHOTOS_INCLUDE },
    orderBy: { id: "asc" },
  });
  return rows.map(toFacility);
}

export async function listSchools(): Promise<C.School[]> {
  const rows = await prisma.school.findMany({ orderBy: { id: "asc" } });
  return rows.map(toSchool);
}

/** Grupy: operator/szkoła/gmina widzą wszystkie (nazwy fikcyjne); mieszkaniec — tylko swoją. */
export async function listGroups(user: User): Promise<C.SportsGroup[]> {
  const where =
    user.role === "RESIDENT" ? { OR: [{ leaderId: user.id }, { members: { some: { id: user.id } } }] } : {};
  const rows = await prisma.sportsGroup.findMany({ where, orderBy: { id: "asc" } });
  // Tylko operator i członkowie znają lidera (ID mieszkańca); szkoła/gmina widzą nazwę i rozmiar.
  const seesLeader = user.role === "OPERATOR" || user.role === "RESIDENT";
  return rows.map((g) => ({ ...toGroup(g), leaderId: seesLeader ? g.leaderId : ANON }));
}

const ANON = "anonymized";

/** Operator: wszystkie; szkoła: urządzenia swoich obiektów (odczyt). Mieszkaniec: tylko urządzenia obiektu,
 *  na który ma aktywny bilet (potrzebne do przycisku „Otwórz wejście”). */
export async function listDevices(user: User, q: { facilityId?: string }, at: Date): Promise<C.Device[]> {
  const where: Record<string, unknown> = {};
  if (q.facilityId) where.facilityId = q.facilityId;
  if (user.role === "SCHOOL") {
    if (!user.schoolId) throw err.forbidden();
    where.facility = { schoolId: user.schoolId };
  } else if (user.role === "RESIDENT") {
    const grants = await prisma.accessGrant.findMany({
      where: { booking: { userId: user.id, status: "CONFIRMED" }, revokedAt: null, validUntil: { gt: at } },
      include: { booking: { include: { resource: true } } },
    });
    const facilityIds = [...new Set(grants.map((g) => g.booking.resource.facilityId))];
    const zoneIds = [...new Set(grants.flatMap((g) => g.authorizedZoneIds))];
    where.AND = [{ facilityId: { in: facilityIds } }, { zoneId: { in: zoneIds } }, { capabilities: { has: "UNLOCK" } }];
  } else if (user.role !== "OPERATOR") {
    throw err.forbidden();
  }
  const rows = await prisma.device.findMany({ where, orderBy: { id: "asc" } });
  return rows.map((d) => toDevice(d, at));
}

export async function listEvents(
  user: User,
  q: { facilityId?: string; since?: string; limit: number; severity?: C.Severity },
  at: Date,
): Promise<C.Event[]> {
  const where: Record<string, unknown> = {};
  if (q.facilityId) where.facilityId = q.facilityId;
  // Dziennik zdarzeń to przeszłość: nigdy nie pokazujemy zdarzeń „z przyszłości” względem zegara serwera
  // (np. serwer uruchomiony bez zegara demo przed chwilą zrzutu seeda).
  where.timestamp = { lte: at, ...(q.since ? { gt: new Date(q.since) } : {}) };
  if (q.severity) where.severity = q.severity;
  if (user.role === "SCHOOL") {
    if (!user.schoolId) throw err.forbidden();
    where.facility = { schoolId: user.schoolId };
  } else if (user.role !== "OPERATOR") {
    throw err.forbidden();
  }
  const rows = await prisma.event.findMany({
    where,
    orderBy: [{ timestamp: "desc" }, { id: "desc" }],
    take: q.limit,
  });
  if (user.role === "OPERATOR") return rows.map(toEvent);
  // Szkoła: ID mieszkańców zanonimizowane (jak w /schedule), aby nie dało się powiązać rezerwacji z osobą.
  const actorIds = [...new Set(rows.map((e) => e.actorId).filter((x): x is string => Boolean(x)))];
  const residents = new Set(
    (await prisma.user.findMany({ where: { id: { in: actorIds }, role: "RESIDENT" }, select: { id: true } })).map((u) => u.id),
  );
  return rows.map((e) => ({ ...toEvent(e), actorId: e.actorId && residents.has(e.actorId) ? ANON : e.actorId }));
}

export async function listDemandRequests(
  user: User,
  q: {
    status?: C.DemandStatus;
    from?: string;
    to?: string;
    limit: number;
  },
): Promise<C.DemandRequest[]> {
  const where: Record<string, unknown> = {};
  if (q.status) where.status = q.status;
  if (q.from) where.latestEnd = { gt: new Date(q.from) };
  if (q.to) where.earliestStart = { lt: new Date(q.to) };
  const rows = await prisma.demandRequest.findMany({
    where,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: q.limit,
  });
  // Gmina: wyłącznie dane zagregowane/raportowe — bez ID mieszkańców.
  if (user.role !== "OPERATOR") return rows.map((r) => ({ ...toDemand(r), userId: r.userId ? ANON : null }));
  return rows.map(toDemand);
}

export async function dataSourceInfo(at: Date): Promise<C.DataSourceInfo> {
  const info = await prisma.seedInfo.findUnique({ where: { id: 1 } });
  const snapshot = info ? warsawToUtc(info.anchorDate, "08:00") : null;
  return {
    dataSource: "SYNTHETIC_DEMO",
    disclaimer:
      "Dane demonstracyjne, wygenerowane syntetycznie (stałe ziarno). Nie są to dane ani statystyki MOSiR Lublin ani żadnej szkoły.",
    seed: info?.seed ?? null,
    anchorDate: info?.anchorDate ?? null,
    generatedAt: info?.generatedAt.toISOString() ?? null,
    serverNow: at.toISOString(),
    clockMode: clockMode(),
    snapshotAt: snapshot?.toISOString() ?? null,
    clockBeforeSnapshot: snapshot ? at < snapshot : false,
  };
}
