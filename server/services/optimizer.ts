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
import { AppError, err } from "../errors";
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
  opts: { enforceNow: boolean; asOf?: Date; timeLimitMs?: number },
): Promise<BuiltInput> {
  const contexts = await loadResourceContexts(prisma, {}, range.from, range.to, at, { asOf: opts.asOf });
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
      options: { objective: "REQUESTS", timeLimitMs: opts.timeLimitMs ?? config.optimizerTimeLimitMs, slotMode: "EXACT_SLOTS" },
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

/**
 * JEDNA definicja (backend = packages/optimizer = UI): osobo-minuty = partySize × ŻĄDANY czas gry
 * (servedMinutes; slot może być dłuższy, np. 60 min gry w slocie 90 min liczy się jako 60).
 */
function personMinutes(list: OptimizerAssignment[], requestedMinutes?: Map<string, number>): number {
  return list.reduce((s, a) => {
    const minutes = a.servedMinutes ?? requestedMinutes?.get(a.requestId) ?? Math.round((Date.parse(a.endAt) - Date.parse(a.startAt)) / 60_000);
    return s + a.partySize * minutes;
  }, 0);
}

function requestedMinutesOf(built: BuiltInput): Map<string, number> {
  return new Map(built.input.requests.map((r) => [r.id, r.durationMinutes]));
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
      assignedPersonMinutes: personMinutes(main.assignments, requestedMinutesOf(built)),
      baselineAssignedRequests: base.assignments.length,
      baselineAssignedPersonMinutes: personMinutes(base.assignments, requestedMinutesOf(built)),
    },
    alignment: main.stats,
    baseline: { assignments: base.assignments, unassigned: base.unassigned },
  };
}

/**
 * ZAMROŻONA DEFINICJA BENCHMARKU (v0.3) — identyczna w API, eksporcie fixtures, UI i skrypcie Agenta 3:
 *  - zbiór: seed + data kotwicy z SeedInfo,
 *  - zegar: chwila zrzutu seeda = kotwica 08:00 Europe/Warsaw (NIE zegar serwera),
 *  - stan: rezerwacje/blokady/zasoby utworzone do chwili zrzutu, w stanie z tej chwili
 *    (późniejsze rezerwacje z demo/E2E i późniejsze anulowania nie zmieniają wyniku),
 *  - zakres: [kotwica − 90 dni, kotwica + 14 dni), żądania OPEN + UNFULFILLED z earliestStart w zakresie,
 *  - kandydaci: EXACT_SLOTS + allowedResourceIds (reguła „tylko grupy”), limit węzłów deterministyczny
 *    (limit czasu podniesiony, by wynik nie zależał od szybkości maszyny),
 *  - metryki końcowe: validated (tylko rezerwowalne); osobo-minuty = partySize × żądany czas gry.
 */
export const BENCHMARK_TIME_LIMIT_MS = 120_000;
export const SNAPSHOT_LOCAL_TIME = "08:00";

export async function benchmarkSnapshot() {
  const info = await prisma.seedInfo.findUnique({ where: { id: 1 } });
  if (!info) throw new AppError("INVALID_STATE", "Baza nie jest zaseedowana — brak zamrożonego zbioru (npm run demo:reset)");
  return {
    seed: info.seed,
    anchor: info.anchorDate,
    snapshotAt: warsawToUtc(info.anchorDate, SNAPSHOT_LOCAL_TIME),
    from: warsawToUtc(addDays(info.anchorDate, -90), "00:00"),
    to: warsawToUtc(addDays(info.anchorDate, 14), "00:00"),
  };
}

/**
 * Wejście benchmarku z bazy: żądania OPEN + UNFULFILLED (FULFILLED już zajmują sloty jako rezerwacje).
 * Dla historii to symulacja kontrfaktyczna — „jak można było przydzielić zgłoszony popyt
 * do faktycznie wolnych slotów”. Używane przez endpoint i eksport dla Agenta 3.
 */
export async function buildBenchmarkInput(q: { from?: string; to?: string }) {
  const def = await benchmarkSnapshot();
  const from = q.from ? new Date(q.from) : def.from;
  const to = q.to ? new Date(q.to) : def.to;
  if (to <= from) throw err.validation("'to' musi być po 'from'");
  if (to.getTime() - from.getTime() > 120 * 86_400_000) throw err.validation("Zakres max 120 dni");
  const rows = await prisma.demandRequest.findMany({
    where: { status: { in: ["OPEN", "UNFULFILLED"] }, earliestStart: { gte: from, lt: to } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const built = await buildOptimizerInput(rows.map(toDemand), { from, to }, def.snapshotAt, {
    enforceNow: false,
    asOf: def.snapshotAt,
    timeLimitMs: BENCHMARK_TIME_LIMIT_MS,
  });
  return { built, from, to, seed: def.seed, anchor: def.anchor, snapshotAt: def.snapshotAt };
}

export async function benchmark(q: { from?: string; to?: string }): Promise<BenchmarkResponse> {
  const provider = getOptimizerProvider();
  const { built, from, to, seed, anchor, snapshotAt } = await buildBenchmarkInput(q);
  const t0 = performance.now();
  let report;
  try {
    report = provider.runBenchmark(built.input, `SYNTHETIC_DEMO seed=${seed ?? "?"} anchor=${anchor ?? "?"}`);
  } catch (e) {
    mapOptimizerError(e);
  }
  const runtimeMs = Math.round((performance.now() - t0) * 100) / 100;
  const openIds = new Set(
    (await prisma.demandRequest.findMany({ where: { status: "OPEN", id: { in: built.input.requests.map((r) => r.id) } }, select: { id: true } })).map((r) => r.id),
  );
  // Niezależna weryfikacja: liczymy WYŁĄCZNIE przydziały, które są całym wolnym slotem i nie kolidują
  // (jeden na slot EXCLUSIVE, suma osób <= pojemność slotu CAPACITY, reguła „tylko grupy”).
  const side = (list: OptimizerAssignment[] | undefined) => {
    const a = alignToSlots(built, list ?? [], []);
    return {
      assignedRequests: a.assignments.length,
      assignedPersonMinutes: personMinutes(a.assignments, requestedMinutesOf(built)),
      servedPersons: a.assignments.reduce((s, x) => s + x.partySize, 0),
      alignment: a.stats,
    };
  };
  const opt = side(report.assignments?.optimizer);
  const fifo = side(report.assignments?.fifo);
  return {
    dataSource: "SYNTHETIC_DEMO",
    disclaimer: DISCLAIMER,
    definition: {
      version: "v0.3",
      clock: "SEED_SNAPSHOT",
      snapshotAt: snapshotAt.toISOString(),
      requestStatuses: ["OPEN", "UNFULFILLED"],
      openRequests: built.input.requests.filter((r) => openIds.has(r.id)).length,
      unfulfilledRequests: built.input.requests.length - built.input.requests.filter((r) => openIds.has(r.id)).length,
      slotMode: "EXACT_SLOTS",
      personMinutes: "partySize × requested durationMinutes",
      finalMetrics: "validated",
    },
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

/** Wynik benchmarku bez pól czasu wykonania — do porównań (API = fixtures = skrypt Agenta 3) i commitowania. */
export function stableBenchmark(b: BenchmarkResponse) {
  const { runtimeMs: _r, report, ...rest } = b;
  const { optimizer, fifo, ...reportRest } = report as typeof report & { fifo: { runtimeMs?: number } };
  const { runtimeMs: _o, ...opt } = optimizer;
  const { runtimeMs: _f, ...base } = fifo;
  void _r; void _o; void _f;
  return { ...rest, report: { ...reportRest, optimizer: opt, fifo: base } };
}
