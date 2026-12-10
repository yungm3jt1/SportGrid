/**
 * Adapter optymalizatora: zbiera AKTUALNE sloty/zasoby/okna personelu z bazy, wywołuje czystą funkcję
 * z packages/optimizer (Agent 3) i zwraca rekomendacje READ-ONLY.
 * Zatwierdzenie = zwykły POST /bookings/hold (ponowna kontrola + blokada wiersza zasobu).
 *
 * Wyrównanie do siatki: algorytm może zaproponować start w środku wolnego okna (siatka 15 min).
 * Backend rezerwuje wyłącznie całe sloty z /availability, więc każdy przydział mapujemy na slot,
 * który go zawiera. Przydziały, których nie da się tak zmapować (lub kolidują po mapowaniu),
 * zwracamy jako Unassigned z jawnym powodem — nigdy nie zwracamy rekomendacji, której nie da się zarezerwować.
 */
import type * as C from "@/lib/contracts/domain";
import type {
  AlignmentStats,
  BenchmarkResponse,
  OptimizerAssignment,
  OptimizerInput,
  OptimizerUnassigned,
  RecommendResponse,
} from "@/lib/contracts/optimizer";
import { prisma } from "../db";
import { config } from "../config";
import { err } from "../errors";
import { addDays, warsawToUtc } from "../time";
import { priceFor } from "../domain/slots";
import { toDemand } from "../mappers";
import { getOptimizerProvider } from "../optimizer/provider";
import { loadResourceContexts, slotsForContext } from "./availability";

const DISCLAIMER =
  "Symulacja na danych SYNTETYCZNYCH (stałe ziarno). Nie jest to statystyka ani prognoza MOSiR — pokazuje działanie algorytmu względem FIFO na identycznych danych.";

interface BuiltInput {
  input: OptimizerInput;
  /** requestId -> czy żądanie pochodzi od grupy (GROUPS_ONLY) */
  hasGroup: Map<string, boolean>;
  groupsOnlyResources: Set<string>;
  resourceById: Map<string, { mode: C.ResourceMode; priceGrossGrosze: number }>;
}

export async function buildOptimizerInput(
  requests: C.DemandRequest[],
  range: { from: Date; to: Date },
  at: Date,
  opts: { enforceNow: boolean },
): Promise<BuiltInput> {
  const contexts = await loadResourceContexts(prisma, {}, range.from, range.to, at);
  const slots = contexts
    .flatMap((ctx) =>
      slotsForContext(ctx, { from: range.from, to: range.to, partySize: 1, now: at, enforceNow: opts.enforceNow }),
    )
    .sort((a, b) => a.startAt.localeCompare(b.startAt) || a.resourceId.localeCompare(b.resourceId));

  // Personel (np. ratownik) jest w grafiku w oknach operatora obiektów z requiresStaff.
  const staffWindows = contexts
    .filter((c) => c.facility.requiresStaff)
    .flatMap((c) =>
      c.windows
        .filter((w) => w.startAt < range.to && w.endAt > range.from)
        .map((w) => ({ facilityId: c.facility.id, startAt: w.startAt.toISOString(), endAt: w.endAt.toISOString() })),
    );

  const sorted = [...requests].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const groupsOnly = new Set(contexts.filter((c) => c.facility.bookingMode === "GROUPS_ONLY").map((c) => c.resource.id));
  const openToAll = contexts.map((c) => c.resource.id).filter((id) => !groupsOnly.has(id));
  return {
    input: {
      requests: sorted.map((r) => ({
        // osoba bez grupy nie może dostać obiektu „tylko dla grup” (ta sama reguła co w POST /bookings/hold)
        ...(r.groupId ? {} : { allowedResourceIds: openToAll }),
        id: r.id,
        requestedSport: r.requestedSport,
        earliestStart: r.earliestStart,
        latestEnd: r.latestEnd,
        durationMinutes: r.durationMinutes,
        partySize: r.partySize,
        preferredFacilityIds: r.preferredFacilityIds,
        ...(r.maxPriceGrosze != null ? { maxPriceGrosze: r.maxPriceGrosze } : {}),
        flexibilityMinutes: r.flexibilityMinutes,
        createdAt: r.createdAt,
      })),
      resources: contexts.map((c) => ({
        id: c.resource.id,
        facilityId: c.facility.id,
        facilityKind: c.facility.kind,
        mode: c.resource.mode,
        capacity: c.resource.capacity,
        priceGrossGrosze: c.resource.priceGrossGrosze,
        durationMinutes: c.resource.durationMinutes,
        sports: c.resource.sports,
        bufferMinutes: c.facility.bufferMinutes,
        requiresStaff: c.facility.requiresStaff,
      })),
      slots: slots.map((s) => ({
        resourceId: s.resourceId,
        startAt: s.startAt,
        endAt: s.endAt,
        remainingCapacity: s.remainingCapacity,
        priceGrosze: s.priceGrosze,
      })),
      staffWindows,
      from: range.from.toISOString(),
      to: range.to.toISOString(),
      // EXACT_SLOTS: kandydaci = wyłącznie całe sloty z /availability -> każdy przydział da się zarezerwować
      options: { objective: "REQUESTS", timeLimitMs: config.optimizerTimeLimitMs, slotMode: "EXACT_SLOTS" },
    },
    hasGroup: new Map(requests.map((r) => [r.id, Boolean(r.groupId)])),
    groupsOnlyResources: groupsOnly,
    resourceById: new Map(contexts.map((c) => [c.resource.id, { mode: c.resource.mode, priceGrossGrosze: c.resource.priceGrossGrosze }])),
  };
}

/**
 * Mapuje przydziały na sloty rezerwacyjne. Kolejność wejściowa = priorytet algorytmu.
 * EXCLUSIVE: jeden przydział na slot. CAPACITY: suma osób <= remainingCapacity slotu.
 */
export function alignToSlots(
  built: BuiltInput,
  assignments: OptimizerAssignment[],
  unassigned: OptimizerUnassigned[],
): { assignments: OptimizerAssignment[]; unassigned: OptimizerUnassigned[]; stats: AlignmentStats } {
  const byResource = new Map<string, { start: number; end: number; startAt: string; endAt: string; cap: number }[]>();
  for (const s of built.input.slots) {
    const list = byResource.get(s.resourceId) ?? [];
    list.push({ start: Date.parse(s.startAt), end: Date.parse(s.endAt), startAt: s.startAt, endAt: s.endAt, cap: s.remainingCapacity });
    byResource.set(s.resourceId, list);
  }
  const used = new Map<string, number>();
  const stats: AlignmentStats = { rawAssigned: assignments.length, bookableAssigned: 0, droppedNotOnGrid: 0, droppedSlotCollision: 0, droppedGroupsOnly: 0 };
  const out: OptimizerAssignment[] = [];
  const extraUnassigned: OptimizerUnassigned[] = [];

  for (const a of assignments) {
    if (built.groupsOnlyResources.has(a.resourceId) && !built.hasGroup.get(a.requestId)) {
      stats.droppedGroupsOnly++;
      extraUnassigned.push({ requestId: a.requestId, reason: "NO_COMPATIBLE_RESOURCE", message: "Obiekt przyjmuje wyłącznie zarejestrowane grupy." });
      continue;
    }
    const s0 = Date.parse(a.startAt);
    const e0 = Date.parse(a.endAt);
    const slot = (byResource.get(a.resourceId) ?? []).find((s) => s.start <= s0 && e0 <= s.end);
    if (!slot) {
      stats.droppedNotOnGrid++;
      extraUnassigned.push({ requestId: a.requestId, reason: "NO_FEASIBLE_ASSIGNMENT", message: "Proponowany termin nie mieści się w jednym slocie rezerwacyjnym (siatka MOSiR)." });
      continue;
    }
    const key = `${a.resourceId}|${slot.startAt}`;
    const res = built.resourceById.get(a.resourceId)!;
    const taken = used.get(key) ?? 0;
    const need = res.mode === "EXCLUSIVE" ? 1 : a.partySize;
    const cap = res.mode === "EXCLUSIVE" ? 1 : slot.cap;
    if (taken + need > cap) {
      stats.droppedSlotCollision++;
      extraUnassigned.push({ requestId: a.requestId, reason: "CONFLICT", message: "Po dopasowaniu do slotu rezerwacyjnego termin pokrywa się z innym przydziałem." });
      continue;
    }
    used.set(key, taken + need);
    out.push({
      ...a,
      startAt: slot.startAt,
      endAt: slot.endAt,
      priceGrosze: priceFor(res, a.partySize),
    });
  }
  stats.bookableAssigned = out.length;
  return { assignments: out, unassigned: [...unassigned, ...extraUnassigned], stats };
}

function personMinutes(list: OptimizerAssignment[]): number {
  return list.reduce((s, a) => s + a.partySize * Math.round((Date.parse(a.endAt) - Date.parse(a.startAt)) / 60_000), 0);
}

function mapOptimizerError(e: unknown): never {
  if (e instanceof RangeError) throw err.validation(e.message);
  if (e instanceof Error && /Zduplikowane/.test(e.message)) throw err.validation(e.message);
  throw e;
}

export async function recommend(
  input: { requests: C.DemandRequest[]; from: string; to: string },
  at: Date,
): Promise<RecommendResponse> {
  const provider = getOptimizerProvider();
  const from = new Date(input.from);
  const to = new Date(input.to);
  if (to <= from) throw err.validation("'to' musi być po 'from'");
  if (to.getTime() - from.getTime() > 31 * 86_400_000) throw err.validation("Zakres max 31 dni");
  if (input.requests.length > config.optimizerMaxRequests) {
    throw err.validation(`Maksymalnie ${config.optimizerMaxRequests} żądań na wywołanie`);
  }
  const built = await buildOptimizerInput(input.requests, { from, to }, at, { enforceNow: true });
  let raw, fifo;
  try {
    raw = provider.recommend(built.input);
    fifo = provider.recommendFifo(built.input);
  } catch (e) {
    mapOptimizerError(e);
  }
  const main = alignToSlots(built, raw.assignments, raw.unassigned);
  const base = alignToSlots(built, fifo.assignments, fifo.unassigned);
  return {
    assignments: main.assignments,
    unassigned: main.unassigned,
    metrics: {
      ...raw.metrics,
      assignedRequests: main.assignments.length,
      assignedPersonMinutes: personMinutes(main.assignments),
      baselineAssignedRequests: base.assignments.length,
      baselineAssignedPersonMinutes: personMinutes(base.assignments),
    },
    alignment: main.stats,
    baseline: { assignments: base.assignments, unassigned: base.unassigned },
  };
}

/** Domyślny zakres benchmarku: cały zbiór seeda (90 dni historii + 14 dni naprzód). */
async function seedRange(at: Date) {
  const info = await prisma.seedInfo.findUnique({ where: { id: 1 } });
  const anchor = info?.anchorDate ?? at.toISOString().slice(0, 10);
  return {
    from: warsawToUtc(addDays(anchor, -90), "00:00"),
    to: warsawToUtc(addDays(anchor, 14), "00:00"),
    anchor: info?.anchorDate ?? null,
    seed: info?.seed ?? null,
  };
}

/**
 * Wejście benchmarku z bazy: żądania OPEN + UNFULFILLED (FULFILLED już zajmują sloty jako rezerwacje).
 * Dla historii to symulacja kontrfaktyczna — „jak można było przydzielić zgłoszony popyt
 * do faktycznie wolnych slotów”. Używane przez endpoint i eksport dla Agenta 3.
 */
export async function buildBenchmarkInput(q: { from?: string; to?: string }, at: Date) {
  const def = await seedRange(at);
  const from = q.from ? new Date(q.from) : def.from;
  const to = q.to ? new Date(q.to) : def.to;
  if (to <= from) throw err.validation("'to' musi być po 'from'");
  if (to.getTime() - from.getTime() > 120 * 86_400_000) throw err.validation("Zakres max 120 dni");
  const rows = await prisma.demandRequest.findMany({
    where: { status: { in: ["OPEN", "UNFULFILLED"] }, earliestStart: { gte: from, lt: to } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const built = await buildOptimizerInput(rows.map(toDemand), { from, to }, at, { enforceNow: false });
  return { built, from, to, seed: def.seed, anchor: def.anchor };
}

export async function benchmark(q: { from?: string; to?: string }, at: Date): Promise<BenchmarkResponse> {
  const provider = getOptimizerProvider();
  const { built, from, to, seed, anchor } = await buildBenchmarkInput(q, at);
  const t0 = performance.now();
  let report;
  try {
    report = provider.runBenchmark(built.input, `SYNTHETIC_DEMO seed=${seed ?? "?"} anchor=${anchor ?? "?"}`);
  } catch (e) {
    mapOptimizerError(e);
  }
  const runtimeMs = Math.round((performance.now() - t0) * 100) / 100;
  // Niezależna weryfikacja: liczymy WYŁĄCZNIE przydziały, które są całym wolnym slotem i nie kolidują
  // (jeden na slot EXCLUSIVE, suma osób <= pojemność slotu CAPACITY, reguła „tylko grupy”).
  const side = (list: OptimizerAssignment[] | undefined) => {
    const a = alignToSlots(built, list ?? [], []);
    return { assignedRequests: a.assignments.length, assignedPersonMinutes: personMinutes(a.assignments), alignment: a.stats };
  };
  const opt = side(report.assignments?.optimizer);
  const fifo = side(report.assignments?.fifo);
  return {
    dataSource: "SYNTHETIC_DEMO",
    disclaimer: DISCLAIMER,
    params: {
      seed,
      anchorDate: anchor,
      from: from.toISOString(),
      to: to.toISOString(),
      totalRequests: built.input.requests.length,
      totalSlots: built.input.slots.length,
      totalResources: built.input.resources.length,
    },
    report,
    validated: {
      optimizer: opt,
      fifo,
      delta: {
        assignedRequests: opt.assignedRequests - fifo.assignedRequests,
        assignedPersonMinutes: opt.assignedPersonMinutes - fifo.assignedPersonMinutes,
      },
    },
    runtimeMs,
  };
}
