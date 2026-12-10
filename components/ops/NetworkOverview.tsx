"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import {
  addDaysYmd,
  BLOCK_TYPE_LABEL,
  formatDateTime,
  formatLongDay,
  formatNumber,
  formatPercent,
  formatRange,
  formatTime,
  getApi,
  plural,
  SPORT_LABEL,
  warsawDayRange,
  warsawMinutes,
  warsawYmd,
  type Booking,
  type Device,
  type Event,
  type Facility,
  type ScheduleBlock,
} from "@/lib/client";
import type { Catalog } from "@/lib/client/catalog";
import { useQuery } from "@/lib/client/hooks";
import { useSession } from "../auth/Session";
import { FacilityMap, type MapPoint } from "../map/FacilityMap";
import { Timeline, type TimelineItem } from "../schedule/Timeline";
import { cn } from "../ui/cn";

const EVENT_LABEL: Record<string, [string, string, string]> = {
  UNLOCK_FAILED: ["nieudane otwarcie", "nieudane otwarcia", "nieudanych otwarć"],
  UNLOCK_EXPIRED: ["polecenie bez potwierdzenia", "polecenia bez potwierdzenia", "poleceń bez potwierdzenia"],
  DEVICE_OFFLINE_ACCESS_ATTEMPT: ["próba wejścia przy awarii", "próby wejścia przy awarii", "prób wejścia przy awarii"],
  ACCESS_DENIED: ["odmowa dostępu", "odmowy dostępu", "odmów dostępu"],
  COUNT_MISMATCH: ["rozbieżność licznika", "rozbieżności licznika", "rozbieżności licznika"],
  PAYMENT_FAILED: ["odrzucona płatność", "odrzucone płatności", "odrzuconych płatności"],
  SCHEDULE_CHANGED: ["zmiana planu szkoły", "zmiany planu szkoły", "zmian planu szkoły"],
  DEVICE_BATTERY_LOW: ["niska bateria", "niska bateria", "niska bateria"],
  DEVICE_OFFLINE: ["utrata łączności", "utraty łączności", "utrat łączności"],
  BOOKING_CANCELLED: ["anulowana rezerwacja", "anulowane rezerwacje", "anulowanych rezerwacji"],
  ACCESS_DENIED_ZONE: ["odmowa — zła strefa", "odmowy — zła strefa", "odmów — zła strefa"],
  DOOR_HELD_OPEN: ["drzwi otwarte zbyt długo", "drzwi otwarte zbyt długo", "drzwi otwarte zbyt długo"],
};

const short = (f: Facility) => f.name.replace(/\s*\(demo\)$/, "");
/** nazwa urządzenia bez dopisków technicznych („(mock)”, „— AWARIA”) */
const devName = (d: Device) =>
  (d.name ?? d.id)
    .replace(/\s*\(mock\)/i, "")
    .replace(/\s*—\s*AWARIA/i, "")
    .replace(/\s*\(kamera, anonimowy\)/, "");
/** krótka nazwa obiektu do list: „SP 104”, „ZS 105”, „Orlik „Wschód” przy SP 102” */
const facShort = (fs: Facility[], id: string) => {
  const f = fs.find((x) => x.id === id);
  return f ? short(f).replace(/^(Sala gimnastyczna|Basen szkolny)\s*/, "") : id;
};

interface Attention {
  key: string;
  severity: "critical" | "warning";
  title: string;
  detail: string;
  href: string;
  action: string;
  facilityId?: string;
}

/**
 * Przegląd sieci obiektów dla dyspozytora MOSiR.
 * Wszystkie liczby z API (bez stałych): rezerwacje dziś, harmonogram dnia, urządzenia, zdarzenia 24 h,
 * otwarte zgłoszenia, raport 7 dni. Mapa = geografia sieci + stan obiektów; klik → panel kontekstowy.
 */
export function NetworkOverview({ catalog }: { catalog: Catalog }) {
  const { serverNow } = useSession();
  const now = serverNow();
  const today = warsawYmd(new Date(now));
  const day = warsawDayRange(today);
  const week = { from: day.from, to: warsawDayRange(addDaysYmd(today, 7)).from };
  const { facilities, resourceById, schoolById } = catalog;
  const [selected, setSelected] = useState<string | null>(null);

  const schedules = useQuery(
    () => Promise.all(facilities.map((f) => getApi().schedule({ facilityId: f.id, from: day.from, to: day.to }).then((r) => [f.id, r] as const))).then((x) => new Map(x)),
    [day.from, facilities.length],
    { pollMs: 60_000 },
  );
  const devices = useQuery(() => getApi().devices(), [], { pollMs: 15_000 });
  const events = useQuery(() => getApi().events({ limit: 300 }), [], { pollMs: 30_000 });
  const open = useQuery(() => getApi().optimizerRequests({ status: "OPEN", limit: 1000 }), []);
  const report = useQuery(() => getApi().report(week), [week.from]);

  const allBookings: Booking[] = useMemo(
    () => [...(schedules.data?.values() ?? [])].flatMap((s) => s.bookings).filter((b) => b.status !== "CANCELLED" && b.status !== "EXPIRED"),
    [schedules.data],
  );
  const liveNow = allBookings.filter((b) => Date.parse(b.startAt) <= now && now < Date.parse(b.endAt));
  const upcoming = allBookings.filter((b) => Date.parse(b.startAt) > now).sort((a, b) => a.startAt.localeCompare(b.startAt));
  const devs: Device[] = useMemo(() => devices.data?.items ?? [], [devices.data]);
  const offline = useMemo(() => devs.filter((d) => !d.online), [devs]);

  // zdarzenia z ostatnich 24 h (wg zegara serwera), bez przyszłych znaczników z seeda
  const recent: Event[] = useMemo(
    () =>
      (events.data?.items ?? []).filter((e) => {
        const t = Date.parse(e.timestamp);
        return t <= now + 60_000 && t > now - 24 * 3600_000 && e.severity !== "INFO";
      }),
    // „now” zaokrąglone do minuty — lista nie przelicza się przy każdym renderze
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [events.data, Math.floor(now / 60_000)],
  );

  const attention: Attention[] = useMemo(() => {
    const out: Attention[] = [];
    for (const f of facilities)
      if (f.status !== "ACTIVE")
        out.push({
          key: `f-${f.id}`,
          severity: "warning",
          title: `${short(f)}: ${f.status === "MAINTENANCE" ? "serwis" : "wyłączony"}`,
          detail: f.statusReason ?? "Obiekt niedostępny dla mieszkańców.",
          href: "/operator/facilities",
          action: "Zarządzaj obiektem",
          facilityId: f.id,
        });
    if (offline.length) {
      const locks = offline.filter((d) => d.capabilities.includes("UNLOCK"));
      out.push({
        key: "offline",
        severity: locks.length ? "critical" : "warning",
        title: `${plural(offline.length, "urządzenie", "urządzenia", "urządzeń")} bez łączności`,
        detail: offline.map((d) => `${devName(d)} (${facShort(facilities, d.facilityId)})`).join(", ") + (locks.length ? " — wejścia przez obsługę (plan B)" : ""),
        href: "/operator/devices",
        action: "Otwórz dyspozytornię",
        facilityId: locks[0]?.facilityId ?? offline[0].facilityId,
      });
    }
    for (const d of devs.filter((x) => x.online && x.batteryPercent != null && x.batteryPercent <= 20)) {
      out.push({
        key: `b-${d.id}`,
        severity: "warning",
        title: `Niska bateria: ${devName(d)} (${d.batteryPercent}%)`,
        detail: `${facShort(facilities, d.facilityId)} · wymień przed kolejnymi rezerwacjami`,
        href: "/operator/devices",
        action: "Szczegóły urządzenia",
        facilityId: d.facilityId,
      });
    }
    const byType = new Map<string, Event[]>();
    for (const e of recent) byType.set(e.type, [...(byType.get(e.type) ?? []), e]);
    for (const [type, list] of byType) {
      const forms = EVENT_LABEL[type];
      const where = [...new Set(list.map((e) => facilities.find((f) => f.id === e.facilityId)).filter(Boolean).map((f) => short(f!)))];
      out.push({
        key: `e-${type}`,
        severity: list.some((e) => e.severity === "CRITICAL") ? "critical" : "warning",
        title: forms ? plural(list.length, ...forms) : plural(list.length, "inne zdarzenie", "inne zdarzenia", "innych zdarzeń"),
        detail: `ostatnie 24 h · ${where.slice(0, 2).join(", ")}${where.length > 2 ? ` i ${where.length - 2} inne` : ""}`,
        href: "/operator/devices",
        action: "Zobacz zdarzenia",
      });
    }
    return out.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "critical" ? -1 : 1));
  }, [facilities, offline, devs, recent]);

  const alertFacilities = new Set(attention.filter((a) => a.facilityId && a.severity === "critical").map((a) => a.facilityId!));
  const todayCount = (fid: string) => allBookings.filter((b) => resourceById.get(b.resourceId)?.facility.id === fid).length;

  const points: MapPoint[] = facilities
    .filter((f) => f.coordinates)
    .map((f) => ({
      id: f.id,
      lat: f.coordinates!.lat,
      lng: f.coordinates!.lng,
      label: `${schoolById.get(f.schoolId)?.shortName ?? short(f)} · ${schedules.data ? todayCount(f.id) : "…"}`,
      title: `${short(f)}: ${schedules.data ? plural(todayCount(f.id), "rezerwacja", "rezerwacje", "rezerwacji") : ""} dziś${f.status !== "ACTIVE" ? ", obiekt niedostępny" : ""}${alertFacilities.has(f.id) ? ", wymaga uwagi" : ""}`,
      state: f.status !== "ACTIVE" ? "closed" : "free",
      alert: alertFacilities.has(f.id),
    }));

  // wolna pojemność 7 dni — z raportu backendu
  const capacity = useMemo(() => {
    const m = new Map<string, { booked: number; available: number }>();
    for (const r of report.data?.byFacilityDay ?? []) {
      const v = m.get(r.facilityId) ?? { booked: 0, available: 0 };
      v.booked += r.bookedMinutes;
      v.available += r.availableMinutes;
      m.set(r.facilityId, v);
    }
    return facilities.map((f) => ({ f, ...(m.get(f.id) ?? { booked: 0, available: 0 }) })).sort((a, b) => b.available - b.booked - (a.available - a.booked));
  }, [report.data, facilities]);

  // popyt bez przydziału wg dzielnicy preferowanego obiektu
  const demand = useMemo(() => {
    const items = open.data?.items ?? [];
    const by = new Map<string, number>();
    for (const r of items) {
      const f = facilities.find((x) => x.id === r.preferredFacilityIds[0]);
      const district = f ? (schoolById.get(f.schoolId)?.district ?? "—").replace(/\s*\(fikc\.\)/, "") : "Bez preferencji";
      by.set(district, (by.get(district) ?? 0) + 1);
    }
    const sports = new Map<string, number>();
    for (const r of items) sports.set(r.requestedSport, (sports.get(r.requestedSport) ?? 0) + 1);
    return {
      total: items.length,
      byDistrict: [...by.entries()].sort((a, b) => b[1] - a[1]),
      topSports: [...sports.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3),
    };
  }, [open.data, facilities, schoolById]);

  const selectedFacility = facilities.find((f) => f.id === selected);

  return (
    <div className="space-y-6">
      {/* nagłówek z bieżącym stanem — typografia zamiast kafelków */}
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok/60" />
              <span className="relative inline-flex size-2 rounded-full bg-ok" />
            </span>
            Na żywo · {formatLongDay(new Date(now).toISOString())}, {formatTime(new Date(now).toISOString())}
          </p>
          <h1 className="mt-1 text-[28px] font-semibold tracking-tight">Przegląd sieci</h1>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          <Stat label="rezerwacje dziś" value={schedules.data ? formatNumber(allBookings.length) : "…"} sub={schedules.data ? `${liveNow.length} trwa teraz` : undefined} href="/operator/schedule" testId="metric-today" />
          <Stat
            label="urządzenia online"
            value={devices.data ? `${devs.length - offline.length}/${devs.length}` : "…"}
            sub={devices.data ? (offline.length ? plural(offline.length, "awaria", "awarie", "awarii") : "bez awarii") : undefined}
            tone={offline.length ? "danger" : undefined}
            href="/operator/devices"
          />
          <Stat
            label="wykorzystanie · 7 dni"
            value={report.data ? formatPercent(report.data.totals.utilization) : "…"}
            sub={report.data ? `${formatNumber(Math.round((report.data.totals.availableMinutes - report.data.totals.bookedMinutes) / 60))} h wolnych` : undefined}
            href="/operator/report"
          />
          <Stat label="zgłoszenia bez terminu" value={open.data ? formatNumber(demand.total) : "…"} sub="do dopasowania" href="/operator/allocation" />
        </dl>
      </header>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          {/* mapa sieci */}
          <section aria-labelledby="map-h" className="overflow-hidden rounded-2xl bg-surface shadow-card ring-1 ring-line">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-3 pt-4">
              <h2 id="map-h" className="text-lg font-semibold">
                Sieć obiektów
              </h2>
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted" aria-label="Legenda mapy">
                <li className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-ink" /> czynny (liczba = rezerwacje dziś)
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-danger" /> wymaga uwagi
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-[#8a918d]" /> nieczynny
                </li>
              </ul>
            </div>
            <FacilityMap points={points} selectedId={selected} onSelect={setSelected} className="h-[340px] sm:h-[380px]" ariaLabel="Mapa sieci obiektów — wybierz obiekt, aby zobaczyć szczegóły" />
          </section>

          {/* dzień na obiektach */}
          <section aria-labelledby="day-h" className="overflow-hidden rounded-2xl bg-surface shadow-card ring-1 ring-line">
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pb-3 pt-4">
              <h2 id="day-h" className="text-lg font-semibold">
                Dziś na obiektach
              </h2>
              <p className="text-sm text-ink-muted">
                {upcoming[0]
                  ? `Następna: ${formatTime(upcoming[0].startAt)} · ${resourceById.get(upcoming[0].resourceId)?.facility ? short(resourceById.get(upcoming[0].resourceId)!.facility) : ""}`
                  : schedules.data
                    ? "Brak kolejnych rezerwacji dziś"
                    : ""}
              </p>
            </div>
            {schedules.loading ? (
              <div className="h-64 animate-pulse bg-sunken/60" role="status" aria-label="Ładowanie harmonogramu dnia" />
            ) : schedules.error ? (
              <p className="px-5 pb-5 text-sm text-danger">Nie udało się wczytać harmonogramu dnia.</p>
            ) : (
              <DayTimeline facilities={facilities} schedules={schedules.data!} now={now} selected={selected} catalog={catalog} />
            )}
          </section>
        </div>

        <aside className="space-y-6" aria-label="Panel kontekstowy">
          {selectedFacility && (
            <FacilityPanel
              f={selectedFacility}
              catalog={catalog}
              bookings={allBookings.filter((b) => resourceById.get(b.resourceId)?.facility.id === selectedFacility.id)}
              devices={devs.filter((d) => d.facilityId === selectedFacility.id)}
              now={now}
              onClose={() => setSelected(null)}
            />
          )}

          <Section title="Wymaga uwagi" count={devices.data && events.data ? attention.length : undefined}>
            {!devices.data || !events.data ? (
              <div className="h-24 animate-pulse rounded-lg bg-sunken/60" />
            ) : attention.length === 0 ? (
              <p className="text-sm text-ink-muted">Wszystko działa — brak awarii i alertów z ostatnich 24 h.</p>
            ) : (
              <ul className="-mx-2 divide-y divide-line">
                {attention.slice(0, 7).map((a) => (
                  <li key={a.key} className="flex gap-3 px-2 py-2.5">
                    <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", a.severity === "critical" ? "bg-danger" : "bg-warn")} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-medium leading-snug">
                        <span className="sr-only">{a.severity === "critical" ? "Krytyczne: " : "Ostrzeżenie: "}</span>
                        {a.title}
                      </p>
                      <p className="text-sm text-ink-muted">{a.detail}</p>
                      <Link href={a.href} className="mt-0.5 inline-block text-sm font-medium text-brand hover:underline">
                        {a.action} →
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Popyt bez terminu" count={open.data ? demand.total : undefined}>
            {!open.data ? (
              <div className="h-24 animate-pulse rounded-lg bg-sunken/60" />
            ) : demand.total === 0 ? (
              <p className="text-sm text-ink-muted">Wszystkie zgłoszenia mają przydział.</p>
            ) : (
              <>
                <ul className="space-y-2">
                  {demand.byDistrict.slice(0, 4).map(([d, n]) => (
                    <li key={d}>
                      <div className="flex justify-between text-sm">
                        <span>{d}</span>
                        <span className="tabular text-ink-muted">{formatNumber(n)}</span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-sunken">
                        <div className="h-1.5 rounded-full bg-brand" style={{ width: `${(n / demand.byDistrict[0][1]) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-sm text-ink-muted">Najczęściej: {demand.topSports.map(([s, n]) => `${SPORT_LABEL[s] ?? s} (${n})`).join(", ")}</p>
                <Link href="/operator/allocation" className="mt-3 inline-flex h-10 items-center rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-ink/90">
                  Dopasuj terminy →
                </Link>
              </>
            )}
          </Section>

          <Section title="Wolna pojemność · 7 dni">
            {!report.data ? (
              <div className="h-24 animate-pulse rounded-lg bg-sunken/60" />
            ) : (
              <ul className="space-y-3">
                {capacity.map(({ f, booked, available }) => {
                  const u = available ? booked / available : 0;
                  return (
                    <li key={f.id}>
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="truncate">{short(f)}</span>
                        <span className="shrink-0 tabular text-ink-muted">{available ? `${formatNumber(Math.round((available - booked) / 60))} h wolne` : "nieczynny"}</span>
                      </div>
                      <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-signal-soft ring-1 ring-inset ring-[#b5dc3a]/40" title={`Wykorzystanie ${formatPercent(u)}`}>
                        <div className="h-full bg-brand" style={{ width: `${u * 100}%` }} />
                      </div>
                    </li>
                  );
                })}
                <li className="flex gap-4 pt-1 text-xs text-ink-muted">
                  <span className="flex items-center gap-1.5">
                    <span className="h-1.5 w-4 rounded-full bg-brand" /> zarezerwowane
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-1.5 w-4 rounded-full bg-signal-soft ring-1 ring-[#b5dc3a]/60" /> wolne okna MOSiR
                  </span>
                </li>
              </ul>
            )}
          </Section>
        </aside>
      </div>
      <p className="text-xs text-ink-subtle">Wszystkie liczby wyliczone z danych syntetycznych przez API; lokalizacje obiektów są poglądowe.</p>
    </div>
  );
}

function Stat({ label, value, sub, href, tone, testId }: { label: string; value: string; sub?: string; href: string; tone?: "danger"; testId?: string }) {
  return (
    <Link href={href} className="group block" data-testid={testId}>
      <dt className="text-xs uppercase tracking-[0.06em] text-ink-muted group-hover:text-ink">{label}</dt>
      <dd className={cn("font-display text-[28px] font-semibold leading-tight tabular", tone === "danger" ? "text-danger" : "text-ink")}>{value}</dd>
      {sub && <dd className="text-sm text-ink-muted">{sub}</dd>}
    </Link>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-surface p-5 shadow-card ring-1 ring-line">
      <h2 className="mb-3 flex items-baseline gap-2 text-lg font-semibold">
        {title}
        {count !== undefined && <span className="font-sans text-sm font-normal text-ink-muted tabular">{count}</span>}
      </h2>
      {children}
    </section>
  );
}

function DayTimeline({
  facilities,
  schedules,
  now,
  selected,
  catalog,
}: {
  facilities: Facility[];
  schedules: Map<string, { blocks: ScheduleBlock[]; bookings: Booking[] }>;
  now: number;
  selected: string | null;
  catalog: Catalog;
}) {
  const ordered = selected ? [...facilities].sort((a, b) => Number(b.id === selected) - Number(a.id === selected)) : facilities;
  const rows = ordered.flatMap((f) =>
    f.resources.map((r) => ({
      id: r.id,
      label: r.name,
      sublabel: `${catalog.schoolById.get(f.schoolId)?.shortName ?? short(f)}${f.status !== "ACTIVE" ? " · nieczynny" : ""}`,
    })),
  );
  const items: TimelineItem[] = [];
  for (const [, s] of schedules) {
    for (const b of s.blocks) {
      const pos = { rowId: b.resourceId, startMin: warsawMinutes(b.startAt), endMin: warsawYmd(b.endAt) === warsawYmd(b.startAt) ? warsawMinutes(b.endAt) : 24 * 60 };
      if (b.type === "OPERATOR") items.push({ id: b.id, ...pos, tone: "mosir", band: true, title: `${BLOCK_TYPE_LABEL.OPERATOR} ${formatRange(b.startAt, b.endAt)}` });
      else
        items.push({
          id: b.id,
          ...pos,
          tone: b.type === "SCHOOL" ? "school" : "maintenance",
          label: b.reason,
          title: `${BLOCK_TYPE_LABEL[b.type]}: ${b.reason}, ${formatRange(b.startAt, b.endAt)}`,
        });
    }
    for (const b of s.bookings) {
      if (b.status === "CANCELLED" || b.status === "EXPIRED") continue;
      items.push({
        id: b.id,
        rowId: b.resourceId,
        startMin: warsawMinutes(b.startAt),
        endMin: warsawMinutes(b.endAt),
        tone: b.status === "HOLD" ? "hold" : Date.parse(b.endAt) <= now ? "muted" : "booking",
        label: `${b.partySize}`,
        title: `Rezerwacja ${formatRange(b.startAt, b.endAt)}, ${b.partySize} os.${b.status === "HOLD" ? " (czeka na płatność)" : ""}`,
      });
    }
  }
  // oś czasu z danych: od najwcześniejszego okna MOSiR / rezerwacji (−1 h) do najpóźniejszego końca — popołudnie zawsze widoczne
  const relevant = items.filter((i) => i.band || i.tone === "booking" || i.tone === "hold" || i.tone === "muted");
  const fromMin = relevant.length ? Math.max(6 * 60, Math.floor(Math.min(...relevant.map((i) => i.startMin)) / 60) * 60 - 60) : 14 * 60;
  const toMin = relevant.length ? Math.min(24 * 60, Math.ceil(Math.max(...relevant.map((i) => i.endMin)) / 60) * 60) : 22 * 60;
  return (
    <div>
      <Timeline rows={rows} items={items} fromMin={fromMin} toMin={toMin} rowHeight={36} nowMin={warsawMinutes(new Date(now).toISOString())} ariaLabel="Plan dnia na wszystkich zasobach" bare />
      <ul className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-5 py-3 text-xs text-ink-muted" aria-label="Legenda">
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-4 rounded-[3px] bg-layer-mosir-soft" /> okno MOSiR
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-4 rounded-[3px] border border-layer-school/50 bg-layer-school-soft" /> zajęcia szkoły
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-4 rounded-[3px] bg-brand" /> rezerwacja (liczba osób)
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-0.5 bg-danger/80" /> teraz
        </li>
      </ul>
    </div>
  );
}

function FacilityPanel({
  f,
  catalog,
  bookings,
  devices,
  now,
  onClose,
}: {
  f: Facility;
  catalog: Catalog;
  bookings: Booking[];
  devices: Device[];
  now: number;
  onClose: () => void;
}) {
  const next = bookings.filter((b) => Date.parse(b.endAt) > now).sort((a, b) => a.startAt.localeCompare(b.startAt));
  const school = catalog.schoolById.get(f.schoolId);
  return (
    <section className="rounded-2xl bg-night p-5 text-night-ink shadow-pop" aria-label={`Szczegóły: ${short(f)}`} data-testid="facility-panel">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-[0.08em] text-night-muted">{school?.district.replace(/\s*\(fikc\.\)/, "")}</p>
          <h2 className="text-lg font-semibold leading-snug text-white">{short(f)}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Zamknij szczegóły" className="grid size-8 place-items-center rounded-full text-night-muted hover:bg-night-2 hover:text-white">
          ✕
        </button>
      </div>
      <p className="mt-1 text-sm text-night-muted">{f.status === "ACTIVE" ? "Czynny" : f.statusReason ?? "Niedostępny"}</p>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-night-muted">Dziś</dt>
          <dd className="font-display text-2xl font-semibold text-white tabular">{bookings.length}</dd>
        </div>
        <div>
          <dt className="text-night-muted">Następna</dt>
          <dd className="font-display text-2xl font-semibold text-white tabular">{next[0] ? formatTime(next[0].startAt) : "—"}</dd>
        </div>
      </dl>
      {devices.length > 0 && (
        <ul className="mt-4 space-y-1.5 border-t border-night-line pt-3 text-sm">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2">
              <span className="truncate">{d.name ?? d.id}</span>
              <span className={cn("shrink-0 text-xs font-medium", d.online ? "text-signal" : "text-[#ff8a7a]")}>{d.online ? "online" : "offline"}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex gap-3 text-sm">
        <Link href="/operator/schedule" className="font-medium text-signal hover:underline">
          Harmonogram
        </Link>
        <Link href="/operator/devices" className="font-medium text-signal hover:underline">
          Urządzenia
        </Link>
      </div>
    </section>
  );
}
