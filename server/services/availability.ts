import type { Facility, Resource, School } from "@prisma/client";
import { isDemoStageOn } from "../demoStage";
import type { Slot } from "@/lib/contracts/domain";
import type { SchoolRules } from "@/lib/contracts/domain";
import { prisma, type Tx } from "../db";
import { err } from "../errors";
import { addMinutes } from "../time";
import { evaluateSlot, gridSlots, priceFor, type ActiveBooking, type Interval, type SlotResource } from "../domain/slots";

export const MAX_RANGE_DAYS = 31;

export interface ResourceContext {
  resource: Resource;
  facility: Facility;
  school: School;
  slotResource: SlotResource;
  windows: Interval[];
  blockers: (Interval & { id: string })[];
  active: ActiveBooking[];
}

type Db = Tx | typeof prisma;

/**
 * Zajmujące termin = CONFIRMED, COMPLETED lub HOLD przed wygaśnięciem (liczone z bazy, nie z cache).
 * COMPLETED ma znaczenie tylko dla przeszłości (benchmark kontrfaktyczny).
 */
export function activeBookingWhere(at: Date) {
  return {
    OR: [
      { status: { in: ["CONFIRMED" as const, "COMPLETED" as const] } },
      { status: "HOLD" as const, holdExpiresAt: { gt: at } },
    ],
  };
}

/**
 * Zajętość „na chwilę asOf” (zamrożony stan zbioru, np. benchmark): tylko rekordy utworzone do asOf,
 * w stanie z tamtej chwili — późniejsze rezerwacje/blokady (demo, E2E) i późniejsze anulowania nie zmieniają wyniku.
 */
function occupyingAsOfWhere(asOf: Date) {
  return {
    createdAt: { lte: asOf },
    OR: [
      { status: { in: ["CONFIRMED" as const, "COMPLETED" as const] } },
      { status: "CANCELLED" as const, cancelledAt: { gt: asOf } },
      { status: { in: ["HOLD" as const, "EXPIRED" as const] }, holdExpiresAt: { gt: asOf } },
    ],
  };
}

async function snapshotFacilityStatus(db: Db): Promise<Record<string, Facility["status"]> | null> {
  const info = await db.seedInfo.findUnique({ where: { id: 1 } });
  const map = (info?.summary as { facilityStatusAtSnapshot?: Record<string, Facility["status"]> } | null)?.facilityStatusAtSnapshot;
  return map ?? null;
}

export async function loadResourceContexts(
  db: Db,
  where: { resourceIds?: string[]; facilityId?: string },
  from: Date,
  to: Date,
  at: Date,
  opts: { asOf?: Date } = {},
): Promise<ResourceContext[]> {
  const asOf = opts.asOf;
  const resources = await db.resource.findMany({
    where: {
      ...(where.resourceIds ? { id: { in: where.resourceIds } } : {}),
      ...(where.facilityId ? { facilityId: where.facilityId } : {}),
      ...(asOf ? { createdAt: { lte: asOf } } : {}),
    },
    include: { facility: { include: { school: true } } },
    orderBy: { id: "asc" },
  });
  if (resources.length === 0) return [];
  const ids = resources.map((r) => r.id);
  const maxBuffer = Math.max(...resources.map((r) => r.facility.bufferMinutes));
  const padFrom = addMinutes(from, -(24 * 60));
  const padTo = addMinutes(to, 24 * 60 + maxBuffer);

  const [blocks, bookings] = await Promise.all([
    db.scheduleBlock.findMany({
      where: { resourceId: { in: ids }, startAt: { lt: padTo }, endAt: { gt: padFrom }, ...(asOf ? { createdAt: { lte: asOf } } : {}) },
    }),
    db.booking.findMany({
      where: { resourceId: { in: ids }, startAt: { lt: padTo }, endAt: { gt: padFrom }, ...(asOf ? occupyingAsOfWhere(asOf) : activeBookingWhere(at)) },
      select: { id: true, resourceId: true, startAt: true, endAt: true, partySize: true },
    }),
  ]);

  // asOf: status obiektu z chwili zrzutu (SeedInfo), nie bieżący — zamrożony benchmark
  const frozenStatus = asOf ? await snapshotFacilityStatus(db) : null;

  return resources.map((r) => {
    const { school, ...facilityNow } = r.facility;
    const facility = frozenStatus?.[facilityNow.id] ? { ...facilityNow, status: frozenStatus[facilityNow.id] } : facilityNow;
    return {
      resource: r,
      facility,
      school,
      slotResource: {
        id: r.id,
        mode: r.mode,
        capacity: r.capacity,
        durationMinutes: r.durationMinutes,
        priceGrossGrosze: r.priceGrossGrosze,
        bufferMinutes: facility.bufferMinutes,
      },
      windows: blocks.filter((b) => b.resourceId === r.id && b.type === "OPERATOR"),
      blockers: blocks.filter((b) => b.resourceId === r.id && b.type !== "OPERATOR"),
      active: bookings.filter((b) => b.resourceId === r.id),
    };
  });
}

export interface SlotOptions {
  from: Date;
  to: Date;
  partySize: number;
  now: Date;
  /** false = symulacja kontrfaktyczna (benchmark historyczny) — nie odrzucamy slotów z przeszłości */
  enforceNow?: boolean;
}

export function minNoticeMinutes(school: School): number {
  const rules = school.rules as unknown as SchoolRules;
  return Math.max(0, Math.round((rules?.minNoticeHours ?? 0) * 60));
}

export function slotsForContext(ctx: ResourceContext, opts: SlotOptions): Slot[] {
  if (ctx.facility.status !== "ACTIVE") return [];
  const enforceNow = opts.enforceNow ?? true;
  // tryb prezentacji: bez minimalnego wyprzedzenia (slot, który właśnie trwa, i tak odpada — liczy się start)
  const earliest = enforceNow ? addMinutes(opts.now, isDemoStageOn() ? 0 : minNoticeMinutes(ctx.school)) : null;
  const out: Slot[] = [];
  for (const s of gridSlots(ctx.windows, ctx.resource.durationMinutes, ctx.facility.bufferMinutes)) {
    if (s.startAt < opts.from || s.startAt >= opts.to) continue;
    if (earliest && s.startAt < earliest) continue;
    const v = evaluateSlot(s, ctx.slotResource, ctx.blockers, ctx.active, opts.partySize);
    if (!v.ok) continue;
    out.push({
      resourceId: ctx.resource.id,
      startAt: s.startAt.toISOString(),
      endAt: s.endAt.toISOString(),
      remainingCapacity: v.remainingCapacity,
      priceGrosze: priceFor(ctx.resource, opts.partySize),
    });
  }
  return out;
}

export function assertRange(from: Date, to: Date, maxDays = MAX_RANGE_DAYS): void {
  if (to <= from) throw err.validation("Zakres: 'to' musi być po 'from'");
  if (to.getTime() - from.getTime() > maxDays * 86_400_000) {
    throw err.validation(`Zakres nie może przekraczać ${maxDays} dni`);
  }
}

export async function getAvailability(params: {
  facilityId: string;
  from: Date;
  to: Date;
  partySize: number;
  now: Date;
}): Promise<Slot[]> {
  assertRange(params.from, params.to);
  const facility = await prisma.facility.findUnique({ where: { id: params.facilityId } });
  if (!facility) throw err.notFound("Obiekt");
  const contexts = await loadResourceContexts(prisma, { facilityId: params.facilityId }, params.from, params.to, params.now);
  return contexts
    .flatMap((c) => slotsForContext(c, params))
    .sort((a, b) => a.startAt.localeCompare(b.startAt) || a.resourceId.localeCompare(b.resourceId));
}
