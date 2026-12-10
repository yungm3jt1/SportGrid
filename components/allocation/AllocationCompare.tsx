"use client";

import { useMemo, useState } from "react";
import {
  addDaysYmd,
  FACILITY_KIND_LABEL,
  formatDuration,
  formatLongDay,
  formatNumber,
  formatPrice,
  formatRange,
  formatYmd,
  getApi,
  plural,
  SPORT_LABEL,
  UNASSIGNED_REASON_LABEL,
  warsawDayRange,
  warsawMinutes,
  warsawYmd,
  type DemandRequest,
  type OptimizerAssignment,
  type OptimizerUnassigned,
  type RecommendResponse,
  type SportsGroup,
} from "@/lib/client";
import type { Catalog } from "@/lib/client/catalog";
import { useQuery } from "@/lib/client/hooks";
import { useSession } from "../auth/Session";
import { Legend, Timeline, type TimelineItem } from "../schedule/Timeline";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, CardBody, CardHeader } from "../ui/Card";
import { Segmented } from "../ui/Field";
import { MetricTile } from "../ui/Metric";
import { EmptyState, ErrorState, Notice, SkeletonList } from "../ui/States";
import { cn } from "../ui/cn";
import { ComparisonBars, ComparisonLegend } from "./ComparisonBars";
import { countReasons, UnassignedBreakdown } from "./UnassignedBreakdown";

type Horizon = "7" | "14";
type Outcome = { a?: OptimizerAssignment; u?: OptimizerUnassigned };
type Change = "gained" | "lost" | "moved" | "same" | "none";

interface Row {
  req: DemandRequest;
  fifo: Outcome;
  algo: Outcome;
  change: Change;
}

function classify(f: Outcome, a: Outcome): Change {
  if (a.a && !f.a) return "gained";
  if (!a.a && f.a) return "lost";
  if (a.a && f.a) return a.a.resourceId === f.a.resourceId && a.a.startAt === f.a.startAt ? "same" : "moved";
  return "none";
}

const CHANGE_LABEL: Record<Change, string> = {
  gained: "Zyskało termin",
  lost: "Ustąpiło miejsca",
  moved: "Inny termin",
  same: "Bez zmian",
  none: "Bez przydziału w obu",
};

/**
 * Rekomendacje na najbliższe dni: POST /optimizer/recommend z otwartymi zgłoszeniami (GET /optimizer/requests).
 * Backend liczy algorytm i FIFO na IDENTYCZNYM wejściu (pole `baseline`). Wynik jest read-only — nie tworzy rezerwacji.
 */
export function AllocationCompare({ catalog }: { catalog: Catalog }) {
  const { serverNow } = useSession();
  const [horizon, setHorizon] = useState<Horizon>("14");
  const [runKey, setRunKey] = useState(0);
  const today = warsawYmd(new Date(serverNow()));

  const groups = useQuery(() => getApi().groups(), []);
  const run = useQuery(
    async () => {
      const from = new Date(serverNow()).toISOString();
      const to = warsawDayRange(addDaysYmd(today, Number(horizon))).from;
      const open = await getApi().optimizerRequests({ status: "OPEN", limit: 1000 });
      const requests = open.items.filter((r) => r.earliestStart >= from && r.earliestStart < to);
      if (requests.length === 0) return { requests, result: null as RecommendResponse | null, from, to };
      const clean = requests.map((r) => ({
        id: r.id,
        requestedSport: r.requestedSport,
        earliestStart: r.earliestStart,
        latestEnd: r.latestEnd,
        durationMinutes: r.durationMinutes,
        partySize: r.partySize,
        preferredFacilityIds: r.preferredFacilityIds,
        maxPriceGrosze: r.maxPriceGrosze ?? null,
        flexibilityMinutes: r.flexibilityMinutes,
        createdAt: r.createdAt,
        groupId: r.groupId ?? null,
        userId: r.userId ?? null,
      }));
      const result = await getApi().recommend({ requests: clean, from, to });
      return { requests, result, from, to };
    },
    [horizon, runKey],
  );

  const groupById = useMemo(() => new Map((groups.data?.items ?? []).map((g) => [g.id, g])), [groups.data]);

  const rows = useMemo<Row[]>(() => {
    const d = run.data;
    if (!d?.result) return [];
    const idx = <T extends { requestId: string }>(xs: T[] = []) => new Map(xs.map((x) => [x.requestId, x]));
    const aA = idx(d.result.assignments);
    const aU = idx(d.result.unassigned);
    const fA = idx(d.result.baseline?.assignments);
    const fU = idx(d.result.baseline?.unassigned);
    return d.requests
      .map((req) => {
        const fifo = { a: fA.get(req.id), u: fU.get(req.id) };
        const algo = { a: aA.get(req.id), u: aU.get(req.id) };
        return { req, fifo, algo, change: classify(fifo, algo) };
      })
      .sort((x, y) => x.req.earliestStart.localeCompare(y.req.earliestStart));
  }, [run.data]);

  return (
    <Card>
      <CardHeader
        title="Rekomendacja na najbliższe dni"
        description="Otwarte zgłoszenia grup i mieszkańców przydzielone do faktycznie wolnych slotów — algorytm vs FIFO na identycznych danych."
        action={
          <Button variant="secondary" size="sm" onClick={() => setRunKey((k) => k + 1)} loading={run.refreshing || run.loading}>
            Przelicz
          </Button>
        }
      />
      <CardBody className="space-y-5">
        <Segmented
          label="Horyzont"
          value={horizon}
          onChange={setHorizon}
          options={[
            { value: "7", label: "7 dni" },
            { value: "14", label: "14 dni" },
          ]}
        />
        {run.loading ? (
          <SkeletonList rows={4} label="Liczenie przydziału (algorytm i FIFO)…" />
        ) : run.error ? (
          <ErrorState error={run.error} title="Nie udało się policzyć rekomendacji" onRetry={run.refetch} />
        ) : !run.data?.result ? (
          <EmptyState title="Brak otwartych zgłoszeń w tym horyzoncie" description="Zmień horyzont albo poczekaj na nowe zgłoszenia grup." />
        ) : (
          <Results data={run.data.result} rows={rows} catalog={catalog} groupById={groupById} />
        )}
      </CardBody>
    </Card>
  );
}

function requestLabel(req: DemandRequest, groupById: Map<string, SportsGroup>): string {
  const g = req.groupId ? groupById.get(req.groupId) : undefined;
  return g ? g.name : `${SPORT_LABEL[req.requestedSport] ?? req.requestedSport}, ${req.partySize} os.`;
}

function Results({ data, rows, catalog, groupById }: { data: RecommendResponse; rows: Row[]; catalog: Catalog; groupById: Map<string, SportsGroup> }) {
  const m = data.metrics;
  const fifoAssigned = m.baselineAssignedRequests ?? data.baseline?.assignments.length ?? 0;
  const fifoPM = m.baselineAssignedPersonMinutes ?? 0;
  const changed = rows.filter((r) => r.change !== "same" && r.change !== "none");
  const diffReq = m.assignedRequests - fifoAssigned;
  const diffPM = m.assignedPersonMinutes - fifoPM;
  const prefHits = (side: "fifo" | "algo") =>
    rows.filter((r) => {
      const a = r[side].a;
      const fac = a ? catalog.resourceById.get(a.resourceId)?.facility.id : undefined;
      return fac && r.req.preferredFacilityIds.includes(fac);
    }).length;

  const headline =
    diffReq > 0
      ? `Algorytm obsłużył o ${plural(diffReq, "grupę", "grupy", "grup")} więcej niż FIFO.`
      : diffReq === 0 && diffPM > 0
        ? `Tyle samo obsłużonych zgłoszeń, ale algorytm przydzielił o ${formatNumber(diffPM)} osobo-minut więcej (większe grupy dostały miejsce).`
        : diffReq === 0
          ? "Na tym zestawie oba podejścia dały ten sam wynik liczbowy — różnią się tylko rozmieszczeniem."
          : `Na tym zestawie FIFO obsłużyło więcej zgłoszeń (${formatNumber(-diffReq)}) — algorytm kierował się innym celem; sprawdź szczegóły.`;

  return (
    <div className="space-y-6">
      <Notice tone={diffReq > 0 || diffPM > 0 ? "ok" : "info"} title={headline}>
        Wynik policzony teraz przez backend: {plural(m.totalRequests, "zgłoszenie", "zgłoszenia", "zgłoszeń")}, czas obliczeń {formatNumber(Math.round(m.runtimeMs))} ms
        {m.searchMode === "EXACT" ? (m.provenOptimal ? ", optimum udowodnione" : ", przeszukiwanie dokładne z limitem węzłów") : ", heurystyka"}. To rekomendacja — nie
        tworzy rezerwacji.
      </Notice>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_1.2fr]">
        <div className="space-y-3">
          <ComparisonLegend />
          <ComparisonBars
            caption="Porównanie FIFO i algorytmu"
            rows={[
              { label: "Obsłużone zgłoszenia", fifo: fifoAssigned, algo: m.assignedRequests, max: m.totalRequests, format: (v) => `${formatNumber(v)} / ${formatNumber(m.totalRequests)}` },
              { label: "Osobo-minuty sportu", fifo: fifoPM, algo: m.assignedPersonMinutes, format: formatNumber },
              { label: "Trafione preferowane obiekty", fifo: prefHits("fifo"), algo: prefHits("algo"), max: m.totalRequests, format: formatNumber },
            ]}
          />
        </div>
        <div className="grid grid-cols-2 gap-3 self-start">
          <MetricTile label="Zmienione przydziały" value={formatNumber(changed.length)} detail="zgłoszenia z innym wynikiem niż FIFO" source="benchmark" />
          <MetricTile label="Bez przydziału (algorytm)" value={formatNumber(data.unassigned.length)} detail={`FIFO: ${formatNumber(data.baseline?.unassigned.length ?? 0)}`} source="benchmark" />
          {data.alignment && (
            <MetricTile
              label="Rekomendacje gotowe do rezerwacji"
              value={`${formatNumber(data.alignment.bookableAssigned)} / ${formatNumber(data.alignment.rawAssigned)}`}
              detail="każda = cały wolny slot z /availability"
              source="benchmark"
              className="col-span-2"
            />
          )}
        </div>
      </div>

      <section aria-labelledby="why-unassigned" className="space-y-2">
        <h3 id="why-unassigned" className="text-base font-semibold">
          Dlaczego {plural(data.unassigned.length, "zgłoszenie zostaje", "zgłoszenia zostają", "zgłoszeń zostaje")} bez terminu
        </h3>
        <UnassignedBreakdown fifo={countReasons(data.baseline?.unassigned)} algo={countReasons(data.unassigned)} />
      </section>

      <BeforeAfter rows={rows} catalog={catalog} groupById={groupById} />
      <RequestTable rows={rows} catalog={catalog} groupById={groupById} />
    </div>
  );
}

/** Harmonogram „przed / po” dla wybranego dnia: wiersze = zasoby, dwa panele (FIFO, algorytm). */
function BeforeAfter({ rows, catalog, groupById }: { rows: Row[]; catalog: Catalog; groupById: Map<string, SportsGroup> }) {
  const days = useMemo(() => {
    const s = new Map<string, number>();
    for (const r of rows) for (const a of [r.fifo.a, r.algo.a]) if (a) s.set(warsawYmd(a.startAt), (s.get(warsawYmd(a.startAt)) ?? 0) + (r.change === "same" ? 0 : 1));
    return [...s.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [rows]);
  // domyślnie dzień z największą liczbą zmian — tam różnica metod jest najlepiej widoczna
  const firstChanged = [...days].sort(([da, a], [db, b]) => b - a || da.localeCompare(db))[0]?.[0];
  const [day, setDay] = useState<string | undefined>(undefined);
  const selected = day && days.some(([d]) => d === day) ? day : firstChanged;
  if (!selected) return null;

  const resources = catalog.facilities.flatMap((f) => f.resources.map((r) => ({ r, f })));
  const timelineRows = resources.map(({ r, f }) => ({
    id: r.id,
    label: r.name,
    sublabel: `${catalog.schoolById.get(f.schoolId)?.shortName ?? f.id} · ${(FACILITY_KIND_LABEL[f.kind as keyof typeof FACILITY_KIND_LABEL] ?? f.kind).toLowerCase()}`,
  }));

  const build = (side: "fifo" | "algo"): TimelineItem[] =>
    rows.flatMap((row) => {
      const a = row[side].a;
      if (!a || warsawYmd(a.startAt) !== selected) return [];
      const name = requestLabel(row.req, groupById);
      const changed = row.change !== "same";
      return [
        {
          id: `${side}-${row.req.id}`,
          rowId: a.resourceId,
          startMin: warsawMinutes(a.startAt),
          endMin: warsawMinutes(a.endAt),
          tone: side === "fifo" ? "fifo" : changed ? "changed" : "algo",
          label: name,
          title: `${side === "fifo" ? "FIFO" : "Algorytm"}: ${name} (${row.req.partySize} os.), ${formatRange(a.startAt, a.endAt)}${changed ? ` — ${CHANGE_LABEL[row.change].toLowerCase()}` : ""}`,
          testId: `ba-${side}`,
        } satisfies TimelineItem,
      ];
    });

  const minutes = rows.flatMap((r) => [r.fifo.a, r.algo.a]).filter((a): a is OptimizerAssignment => !!a && warsawYmd(a.startAt) === selected);
  const fromMin = Math.max(6 * 60, Math.floor(Math.min(...minutes.map((a) => warsawMinutes(a.startAt))) / 60) * 60 - 60);
  const toMin = Math.min(24 * 60, Math.ceil(Math.max(...minutes.map((a) => warsawMinutes(a.endAt))) / 60) * 60 + 60);
  const changedToday = rows.filter((r) => r.change !== "same" && r.change !== "none" && [r.fifo.a, r.algo.a, r.req].some((x) => x && warsawYmd("startAt" in x ? x.startAt : x.earliestStart) === selected));

  return (
    <section aria-labelledby="before-after" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 id="before-after" className="text-base font-semibold">
            Harmonogram przed i po
          </h3>
          <p className="text-sm text-ink-muted">Ten sam dzień, te same wolne sloty. Obramowane — przydziały, które algorytm ustawił inaczej niż FIFO.</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dzień">
        {days.map(([d, n]) => (
          <button
            key={d}
            type="button"
            onClick={() => setDay(d)}
            aria-pressed={d === selected}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm",
              d === selected ? "border-brand bg-brand-soft font-medium text-brand-ink" : "border-line-strong bg-surface text-ink-muted hover:bg-sunken",
            )}
          >
            {formatYmd(d)}
            {n > 0 && <span className="rounded-full bg-ink/80 px-1.5 text-xs text-white">{n}</span>}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4">
        <div>
          <p className="mb-1.5 text-sm font-medium">Przed: FIFO (kto pierwszy, ten lepszy)</p>
          <Timeline rows={timelineRows} items={build("fifo")} fromMin={fromMin} toMin={toMin} rowHeight={40} ariaLabel={`FIFO, ${formatYmd(selected)}`} />
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium">Po: algorytm alokacji</p>
          <Timeline rows={timelineRows} items={build("algo")} fromMin={fromMin} toMin={toMin} rowHeight={40} ariaLabel={`Algorytm, ${formatYmd(selected)}`} />
        </div>
      </div>
      <Legend
        items={[
          { tone: "fifo", label: "Przydział FIFO" },
          { tone: "algo", label: "Algorytm — jak FIFO" },
          { tone: "changed", label: "Algorytm — zmiana względem FIFO" },
        ]}
      />
      {changedToday.length > 0 && (
        <ul className="space-y-2" aria-label="Zmiany w tym dniu">
          {changedToday.map((r) => (
            <ChangeExplain key={r.req.id} row={r} catalog={catalog} groupById={groupById} />
          ))}
        </ul>
      )}
    </section>
  );
}

function place(a: OptimizerAssignment | undefined, catalog: Catalog): string {
  if (!a) return "brak przydziału";
  const ctx = catalog.resourceById.get(a.resourceId);
  return `${ctx?.facility.name.replace(/\s*\(demo\)/, "") ?? a.resourceId}, ${formatRange(a.startAt, a.endAt)}`;
}

function ChangeExplain({ row, catalog, groupById }: { row: Row; catalog: Catalog; groupById: Map<string, SportsGroup> }) {
  const why = row.algo.a?.reason ?? row.algo.u?.message ?? (row.algo.u ? UNASSIGNED_REASON_LABEL[row.algo.u.reason] : undefined);
  const tone = row.change === "gained" ? "ok" : row.change === "lost" ? "warn" : "info";
  return (
    <li className="rounded-md border border-line bg-surface p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={tone}>{CHANGE_LABEL[row.change]}</Badge>
        <span className="font-medium">{requestLabel(row.req, groupById)}</span>
        <span className="text-ink-muted">
          · {row.req.partySize} os. · okno {formatRange(row.req.earliestStart, row.req.latestEnd)}
          {row.req.flexibilityMinutes ? ` ±${formatDuration(row.req.flexibilityMinutes)}` : " (sztywne)"}
        </span>
      </div>
      <p className="mt-1">
        FIFO: {place(row.fifo.a, catalog)} → Algorytm: <strong>{place(row.algo.a, catalog)}</strong>
      </p>
      {why && <p className="mt-0.5 text-ink-muted">Dlaczego: {why}</p>}
    </li>
  );
}

function RequestTable({ rows, catalog, groupById }: { rows: Row[]; catalog: Catalog; groupById: Map<string, SportsGroup> }) {
  const [filter, setFilter] = useState<"changed" | "unassigned" | "all">("changed");
  const shown = rows.filter((r) => (filter === "all" ? true : filter === "changed" ? r.change !== "same" && r.change !== "none" : !r.algo.a));
  return (
    <section aria-labelledby="req-table" className="space-y-3">
      <h3 id="req-table" className="text-base font-semibold">
        Kto otrzymał termin i dlaczego
      </h3>
      <Segmented
        label="Pokaż"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "changed", label: `Zmienione (${rows.filter((r) => r.change !== "same" && r.change !== "none").length})` },
          { value: "unassigned", label: `Bez przydziału (${rows.filter((r) => !r.algo.a).length})` },
          { value: "all", label: `Wszystkie (${rows.length})` },
        ]}
      />
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-sunken text-left text-ink-muted">
            <tr>
              <th className="px-3 py-2 font-medium">Zgłoszenie</th>
              <th className="px-3 py-2 font-medium">Okno i preferencje</th>
              <th className="px-3 py-2 font-medium">FIFO</th>
              <th className="px-3 py-2 font-medium">Algorytm</th>
              <th className="px-3 py-2 font-medium">Uzasadnienie</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-ink-muted">
                  Brak zgłoszeń w tym widoku.
                </td>
              </tr>
            )}
            {shown.map((r) => {
              const pref = r.req.preferredFacilityIds.map((id) => catalog.facilityById.get(id)?.name.replace(/\s*\(demo\)/, "") ?? id).join(", ");
              const why = r.algo.a?.reason ?? r.algo.u?.message ?? (r.algo.u ? UNASSIGNED_REASON_LABEL[r.algo.u.reason] ?? r.algo.u.reason : "—");
              return (
                <tr key={r.req.id} className="border-t border-line align-top" data-testid="request-row">
                  <td className="px-3 py-2">
                    <p className="font-medium">{requestLabel(r.req, groupById)}</p>
                    <p className="text-xs text-ink-muted">
                      {r.req.id} · {SPORT_LABEL[r.req.requestedSport] ?? r.req.requestedSport} · {r.req.partySize} os.
                    </p>
                  </td>
                  <td className="px-3 py-2">
                    <p className="tabular">
                      {formatLongDay(r.req.earliestStart)}, {formatRange(r.req.earliestStart, r.req.latestEnd)}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {r.req.flexibilityMinutes ? `elastyczność ±${formatDuration(r.req.flexibilityMinutes)}` : "termin sztywny"}
                      {pref && ` · preferuje: ${pref}`}
                      {r.req.maxPriceGrosze != null && ` · budżet ${formatPrice(r.req.maxPriceGrosze)}`}
                    </p>
                  </td>
                  <td className="px-3 py-2 text-ink-muted">{r.fifo.a ? place(r.fifo.a, catalog) : <span>— {r.fifo.u ? UNASSIGNED_REASON_LABEL[r.fifo.u.reason] ?? "" : ""}</span>}</td>
                  <td className="px-3 py-2">
                    {r.algo.a ? place(r.algo.a, catalog) : "—"}
                    {r.change !== "same" && r.change !== "none" && (
                      <span className="mt-1 block">
                        <Badge tone={r.change === "gained" ? "ok" : r.change === "lost" ? "warn" : "info"}>{CHANGE_LABEL[r.change]}</Badge>
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-ink-muted">{why}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-ink-muted">
        Rekomendacja nie jest rezerwacją. Zatwierdzenie odbywa się zwykłą rezerwacją (blokada 15 min + płatność), z ponowną kontrolą dostępności — dane produkcyjne nie są
        nadpisywane.
      </p>
    </section>
  );
}
