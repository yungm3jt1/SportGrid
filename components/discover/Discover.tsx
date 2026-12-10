"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addDaysYmd,
  FACILITY_KIND_LABEL,
  formatPrice,
  formatTime,
  formatYmd,
  getApi,
  plural,
  SPORT_LABEL,
  warsawDayRange,
  warsawMinutes,
  warsawYmd,
  type Facility,
  type School,
  type Slot,
} from "@/lib/client";
import { useCatalog } from "@/lib/client/catalog";
import { useQuery } from "@/lib/client/hooks";
import { useSession } from "../auth/Session";
import { FacilityMap, type MapPoint } from "../map/FacilityMap";
import { BookingSheetBody, type SlotChoice } from "../resident/BookingSheet";
import { bookingBlocker } from "../resident/FacilitySlots";
import { Sheet } from "../ui/Sheet";
import { cn } from "../ui/cn";
import { facilityPhoto } from "./photos";

type DayPart = "all" | "morning" | "afternoon" | "evening";
type PriceCap = "any" | "free" | "2000" | "5000" | "10000";

const DAY_PARTS: { value: DayPart; label: string; from: number; to: number }[] = [
  { value: "all", label: "Cały dzień", from: 0, to: 24 * 60 },
  { value: "morning", label: "Rano", from: 0, to: 12 * 60 },
  { value: "afternoon", label: "Po południu", from: 12 * 60, to: 17 * 60 },
  { value: "evening", label: "Wieczorem", from: 17 * 60, to: 24 * 60 },
];
const PRICE_CAPS: { value: PriceCap; label: string }[] = [
  { value: "any", label: "Dowolna" },
  { value: "free", label: "Bezpłatnie" },
  { value: "2000", label: "do 20 zł" },
  { value: "5000", label: "do 50 zł" },
  { value: "10000", label: "do 100 zł" },
];

interface Result {
  facility: Facility;
  school?: School;
  /** null = obiekt niedostępny dla tego użytkownika/statusu */
  slots: Slot[] | null;
  blocker: string | null;
  distanceKm?: number;
}

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l");

/**
 * Odkrywanie obiektów: lista ↔ mapa zsynchronizowane, filtry po stronie klienta na danych z GET /availability.
 * Desktop: podział lista | mapa. < 1024 px: przełącznik Lista/Mapa + dolny arkusz wybranego obiektu.
 */
export function Discover() {
  const { user, serverNow } = useSession();
  const catalog = useCatalog();
  const now = serverNow();
  const today = warsawYmd(new Date(now));

  const [query, setQuery] = useState("");
  const [day, setDay] = useState(today);
  const [dayPart, setDayPart] = useState<DayPart>("all");
  const [partySize, setPartySize] = useState(2);
  const [sport, setSport] = useState<string | null>(null);
  const [price, setPrice] = useState<PriceCap>("any");
  const [stepFree, setStepFree] = useState(false);
  const [soon, setSoon] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [view, setView] = useState<"list" | "map">("list");
  const [selected, setSelected] = useState<string | null>(null);
  const [choice, setChoice] = useState<SlotChoice | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [geo, setGeo] = useState<{ state: "off" | "asking" | "on" | "denied"; pos?: { lat: number; lng: number } }>({ state: "off" });
  const rowRefs = useRef(new Map<string, HTMLLIElement>());

  const range = warsawDayRange(day);
  const facilities = useMemo(() => catalog.data?.facilities ?? [], [catalog.data]);

  // dostępność wszystkich obiektów na wybrany dzień (jedno zapytanie na obiekt, równolegle)
  const avail = useQuery(
    async (signal) => {
      const entries = await Promise.all(
        facilities.map(async (f) => {
          const blocker = bookingBlocker(f, user, partySize);
          if (blocker) return [f.id, null] as const;
          try {
            const r = await getApi().availability({ facilityId: f.id, from: range.from, to: range.to, partySize }, signal);
            return [f.id, r.items] as const;
          } catch {
            return [f.id, null] as const;
          }
        }),
      );
      return new Map(entries);
    },
    [facilities.length, range.from, partySize, reloadKey],
    { enabled: facilities.length > 0 },
  );

  const allSports = useMemo(() => [...new Set(facilities.flatMap((f) => f.resources.flatMap((r) => r.sports)))].sort(), [facilities]);

  const results: Result[] = useMemo(() => {
    const part = DAY_PARTS.find((p) => p.value === dayPart)!;
    const cap = price === "any" ? Infinity : price === "free" ? 0 : Number(price);
    const q = norm(query.trim());
    return facilities
      .map((f) => {
        const school = catalog.data?.schoolById.get(f.schoolId);
        const blocker = bookingBlocker(f, user, partySize);
        const raw = avail.data?.get(f.id);
        const slots =
          raw === undefined || raw === null
            ? raw ?? null
            : raw.filter((s) => {
                const m = warsawMinutes(s.startAt);
                if (m < part.from || m >= part.to) return false;
                if (s.priceGrosze > cap) return false;
                if (sport && !f.resources.find((r) => r.id === s.resourceId)?.sports.includes(sport)) return false;
                if (soon && Date.parse(s.startAt) - now > 2 * 3600_000) return false;
                return true;
              });
        const distanceKm = geo.pos && f.coordinates ? haversineKm(geo.pos, f.coordinates) : undefined;
        return { facility: f, school, slots, blocker, distanceKm };
      })
      .filter((r) => {
        if (sport && !r.facility.resources.some((x) => x.sports.includes(sport))) return false;
        if (stepFree && r.facility.accessibility?.stepFreeAccess !== true) return false;
        if (q) {
          const hay = norm(
            [r.facility.name, r.school?.district, r.school?.name, FACILITY_KIND_LABEL[r.facility.kind as keyof typeof FACILITY_KIND_LABEL], ...r.facility.resources.flatMap((x) => x.sports.map((s) => SPORT_LABEL[s] ?? s))].join(" "),
          );
          if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const av = (r: Result) => (r.slots && r.slots.length ? 0 : r.blocker ? 2 : 1);
        if (av(a) !== av(b)) return av(a) - av(b);
        if (a.distanceKm !== undefined && b.distanceKm !== undefined) return a.distanceKm - b.distanceKm;
        return (a.slots?.[0]?.startAt ?? "~").localeCompare(b.slots?.[0]?.startAt ?? "~");
      });
  }, [facilities, catalog.data, avail.data, user, partySize, dayPart, price, sport, soon, now, query, stepFree, geo.pos]);

  const freeCount = results.filter((r) => r.slots && r.slots.length).length;
  const slotCount = results.reduce((n, r) => n + (r.slots?.length ?? 0), 0);
  const activeExtra = Number(price !== "any") + Number(stepFree) + Number(soon);

  const points: MapPoint[] = results
    .filter((r) => r.facility.coordinates)
    .map((r) => {
      const min = r.slots?.length ? Math.min(...r.slots.map((s) => s.priceGrosze)) : null;
      const state: MapPoint["state"] = r.blocker ? "closed" : r.slots?.length ? "free" : "none";
      return {
        id: r.facility.id,
        lat: r.facility.coordinates!.lat,
        lng: r.facility.coordinates!.lng,
        label: state === "closed" ? "nieczynne" : state === "none" ? "brak" : min === 0 ? "0 zł" : formatPrice(min!).replace(",00", ""),
        title: `${r.facility.name}: ${state === "free" ? plural(r.slots!.length, "wolny termin", "wolne terminy", "wolnych terminów") : state === "none" ? "brak wolnych terminów" : "niedostępny"}`,
        state,
      };
    });

  const select = useCallback((id: string, from: "map" | "list") => {
    setSelected(id);
    if (from === "map") rowRefs.current.get(id)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);

  function locate() {
    if (!("geolocation" in navigator)) return setGeo({ state: "denied" });
    setGeo({ state: "asking" });
    navigator.geolocation.getCurrentPosition(
      (p) => setGeo({ state: "on", pos: { lat: p.coords.latitude, lng: p.coords.longitude } }),
      () => setGeo({ state: "denied" }),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  }

  useEffect(() => {
    if (selected && !results.some((r) => r.facility.id === selected)) setSelected(null);
  }, [results, selected]);

  const days = Array.from({ length: 7 }, (_, i) => addDaysYmd(today, i));
  const sel = results.find((r) => r.facility.id === selected);
  const loading = catalog.loading || (avail.loading && !avail.data);

  const filters = (
    <div className="space-y-3 border-b border-line bg-canvas px-4 pb-3 pt-4 sm:px-5">
      <div className="flex gap-2">
        <label className="relative flex-1">
          <span className="sr-only">Szukaj</span>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-ink-subtle" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Obiekt, sport lub dzielnica"
            className="h-11 w-full rounded-full border border-line-strong bg-surface pl-10 pr-4 text-[15px] shadow-card placeholder:text-ink-subtle focus-visible:border-brand"
            data-testid="discover-search"
          />
        </label>
        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={moreOpen}
          className={cn(
            "inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium",
            moreOpen || activeExtra ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink hover:bg-sunken",
          )}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
            <circle cx="16" cy="6" r="2" />
            <circle cx="10" cy="12" r="2" />
            <circle cx="18" cy="18" r="2" />
          </svg>
          Filtry{activeExtra ? ` · ${activeExtra}` : ""}
        </button>
      </div>

      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 scrollbar-thin sm:-mx-5 sm:px-5" role="radiogroup" aria-label="Dzień">
        {days.map((d, i) => {
          const on = d === day;
          const date = new Date(`${d}T12:00:00Z`);
          return (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setDay(d)}
              className={cn(
                "flex min-w-[58px] shrink-0 flex-col items-center rounded-xl border px-2.5 py-1.5 transition-colors",
                on ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink hover:border-line-strong",
              )}
            >
              <span className={cn("text-[11px] uppercase tracking-wide", on ? "text-white/75" : "text-ink-subtle")}>
                {i === 0 ? "Dziś" : i === 1 ? "Jutro" : date.toLocaleDateString("pl-PL", { weekday: "short", timeZone: "UTC" }).replace(".", "")}
              </span>
              <span className="font-display text-lg font-semibold leading-tight">{date.getUTCDate()}</span>
            </button>
          );
        })}
      </div>

      <div className="-mx-4 flex items-center gap-3 overflow-x-auto px-4 scrollbar-thin sm:-mx-5 sm:px-5">
        <div className="flex shrink-0 items-center gap-1.5 text-sm">
          <span id="party-label" className="text-ink-muted">
            Osoby
          </span>
          <div className="inline-flex items-center rounded-full border border-line-strong bg-surface" role="group" aria-labelledby="party-label">
            <button type="button" aria-label="Mniej osób" onClick={() => setPartySize((n) => Math.max(1, n - 1))} className="grid size-8 place-items-center rounded-full hover:bg-sunken">
              −
            </button>
            <span className="w-6 text-center font-semibold tabular" aria-live="polite">
              {partySize}
            </span>
            <button type="button" aria-label="Więcej osób" onClick={() => setPartySize((n) => Math.min(30, n + 1))} className="grid size-8 place-items-center rounded-full hover:bg-sunken">
              +
            </button>
          </div>
        </div>
        <span aria-hidden="true" className="h-5 w-px shrink-0 bg-line-strong" />
        <div className="flex shrink-0 gap-1" role="radiogroup" aria-label="Pora dnia">
          {DAY_PARTS.map((p) => (
            <button
              key={p.value}
              type="button"
              role="radio"
              aria-checked={dayPart === p.value}
              onClick={() => setDayPart(p.value)}
              className={cn("h-8 shrink-0 rounded-full px-3 text-sm", dayPart === p.value ? "bg-brand-soft font-medium text-brand-ink" : "text-ink-muted hover:bg-sunken")}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 scrollbar-thin sm:-mx-5 sm:px-5" role="group" aria-label="Sport">
        {allSports.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={sport === s}
            onClick={() => setSport((cur) => (cur === s ? null : s))}
            className={cn(
              "h-8 shrink-0 rounded-full border px-3 text-sm",
              sport === s ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink",
            )}
          >
            {SPORT_LABEL[s] ?? s}
          </button>
        ))}
      </div>

      {moreOpen && (
        <div className="grid gap-4 rounded-xl bg-surface p-4 shadow-card sm:grid-cols-2">
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Cena za termin</legend>
            <div className="flex flex-wrap gap-1.5">
              {PRICE_CAPS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  aria-pressed={price === p.value}
                  onClick={() => setPrice(p.value)}
                  className={cn("h-8 rounded-full border px-3 text-sm", price === p.value ? "border-ink bg-ink text-white" : "border-line-strong text-ink-muted hover:bg-sunken")}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="mb-1.5 text-sm font-medium">Dostępność i czas</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-brand" checked={stepFree} onChange={(e) => setStepFree(e.target.checked)} />
              Wejście bez schodów
            </label>
            <label className={cn("flex items-center gap-2 text-sm", day !== today && "text-ink-subtle")}>
              <input type="checkbox" className="size-4 accent-brand" checked={soon} disabled={day !== today} onChange={(e) => setSoon(e.target.checked)} />
              Wolne w ciągu 2 godzin {day !== today && "(tylko dziś)"}
            </label>
          </fieldset>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button
              type="button"
              onClick={locate}
              disabled={geo.state === "asking"}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-line-strong px-3 text-sm hover:bg-sunken"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="3" />
                <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
              </svg>
              {geo.state === "on" ? "Odległość od Ciebie włączona" : geo.state === "asking" ? "Pytamy przeglądarkę…" : "Pokaż odległość ode mnie"}
            </button>
            <span className="text-xs text-ink-muted">
              {geo.state === "denied" ? "Brak zgody na lokalizację — sortujemy według najbliższego terminu." : "Lokalizacja zostaje w Twojej przeglądarce, nie wysyłamy jej na serwer."}
            </span>
            {activeExtra > 0 && (
              <button type="button" className="ml-auto text-sm font-medium text-brand hover:underline" onClick={() => (setPrice("any"), setStepFree(false), setSoon(false))}>
                Wyczyść filtry
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const list = (
    <div className="flex min-h-0 flex-col">
      <p className="px-4 pb-1 pt-3 text-sm text-ink-muted sm:px-5" aria-live="polite" data-testid="search-summary">
        {loading
          ? "Sprawdzamy wolne terminy…"
          : `${formatYmd(day)} · ${partySize} os. — ${freeCount ? `${plural(slotCount, "wolny termin", "wolne terminy", "wolnych terminów")} w ${plural(freeCount, "obiekcie", "obiektach", "obiektach")}` : "brak wolnych terminów"}`}
      </p>
      <ul className="divide-y divide-line" aria-label="Obiekty">
        {loading
          ? [0, 1, 2].map((i) => (
              <li key={i} className="flex gap-4 px-4 py-4 sm:px-5" aria-hidden="true">
                <div className="h-24 w-28 shrink-0 animate-pulse rounded-xl bg-sunken" />
                <div className="flex-1 space-y-2">
                  <div className="h-5 w-2/3 animate-pulse rounded bg-sunken" />
                  <div className="h-4 w-1/2 animate-pulse rounded bg-sunken" />
                  <div className="h-8 w-3/4 animate-pulse rounded bg-sunken" />
                </div>
              </li>
            ))
          : results.map((r) => (
              <ResultRow
                key={r.facility.id}
                r={r}
                partySize={partySize}
                selected={selected === r.facility.id}
                onSelect={() => select(r.facility.id, "list")}
                onPick={setChoice}
                refCb={(el) => (el ? rowRefs.current.set(r.facility.id, el) : rowRefs.current.delete(r.facility.id))}
              />
            ))}
      </ul>
      {!loading && results.length === 0 && (
        <div className="px-5 py-10 text-center">
          <p className="font-display text-lg font-semibold">Nic nie pasuje do wyszukiwania</p>
          <p className="mt-1 text-sm text-ink-muted">Spróbuj innej nazwy, sportu lub dzielnicy.</p>
          <button type="button" className="mt-3 text-sm font-medium text-brand hover:underline" onClick={() => (setQuery(""), setSport(null))}>
            Pokaż wszystkie obiekty
          </button>
        </div>
      )}
      {!loading && results.length > 0 && freeCount === 0 && days.indexOf(day) < 6 && (
        <div className="px-5 py-6 text-center">
          <p className="text-sm text-ink-muted">W tym dniu wszystko zajęte dla wybranych filtrów.</p>
          <button type="button" className="mt-2 inline-flex h-10 items-center rounded-full bg-ink px-4 text-sm font-medium text-white" onClick={() => setDay(addDaysYmd(day, 1))}>
            Sprawdź {formatYmd(addDaysYmd(day, 1))}
          </button>
        </div>
      )}
      <p className="mt-auto px-5 py-4 text-xs leading-relaxed text-ink-subtle">
        Obiekty, adresy i lokalizacje na mapie są demonstracyjne — nie oznaczają, że wskazane szkoły prowadzą takie rezerwacje. Zdjęcia poglądowe z Wikimedia Commons.
      </p>
    </div>
  );

  return (
    <div className="relative min-h-full lg:grid lg:h-full lg:grid-cols-[minmax(420px,500px)_1fr] xl:grid-cols-[540px_1fr]">
      {/* lista */}
      <section aria-label="Wyniki wyszukiwania" className={cn("min-h-0 lg:h-full lg:overflow-y-auto lg:border-r lg:border-line", view === "map" && "hidden lg:block")}>
        {filters}
        {list}
      </section>

      {/* mapa */}
      <section
        aria-label="Mapa"
        className={cn(
          "lg:sticky lg:top-0 lg:block lg:h-full",
          view === "map" ? "absolute inset-0 z-10" : "hidden",
        )}
      >
        <FacilityMap
          points={points}
          selectedId={selected}
          onSelect={(id) => select(id, "map")}
          userLocation={geo.pos ?? null}
          className="h-full w-full"
          ariaLabel="Mapa obiektów sportowych — wybierz znacznik, aby zobaczyć szczegóły"
        />
        {view === "map" && sel && (
          <div className="absolute inset-x-3 bottom-[72px] z-[600] sm:bottom-[84px] lg:hidden" data-testid="map-sheet">
            <SelectedCard r={sel} partySize={partySize} onPick={setChoice} onClose={() => setSelected(null)} />
          </div>
        )}
      </section>

      {/* przełącznik lista/mapa (< lg) */}
      <button
        type="button"
        onClick={() => setView((v) => (v === "list" ? "map" : "list"))}
        className="fixed bottom-[calc(80px+env(safe-area-inset-bottom,0px))] left-1/2 z-30 inline-flex h-11 -translate-x-1/2 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-white shadow-pop sm:bottom-6 lg:hidden"
        data-testid="toggle-map"
      >
        {view === "list" ? (
          <>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Zm0 0v14m6-12v14" />
            </svg>
            Mapa
          </>
        ) : (
          <>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
            </svg>
            Lista
          </>
        )}
      </button>

      <Sheet open={!!choice} onClose={() => setChoice(null)} title="Potwierdź termin">
        {choice && <BookingSheetBody choice={choice} onClose={() => setChoice(null)} onConflict={() => setReloadKey((k) => k + 1)} />}
      </Sheet>
    </div>
  );
}

function SlotChips({ r, partySize, onPick, max = 4 }: { r: Result; partySize: number; onPick: (c: SlotChoice) => void; max?: number }) {
  const slots = r.slots ?? [];
  const shown = slots.slice(0, max);
  return (
    <ul className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 scrollbar-thin sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
      {shown.map((s) => {
        const res = r.facility.resources.find((x) => x.id === s.resourceId)!;
        const capacity = res.mode === "CAPACITY";
        return (
          <li key={`${s.resourceId}-${s.startAt}`}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPick({ facility: r.facility, resource: res, slot: s, partySize });
              }}
              data-testid="slot"
              data-resource-id={s.resourceId}
              data-start-at={s.startAt}
              data-end-at={s.endAt}
              aria-label={`Zarezerwuj ${formatTime(s.startAt)}${r.facility.resources.length > 1 ? `, ${res.name}` : ""}, ${formatPrice(s.priceGrosze)}${capacity ? `, wolnych miejsc ${s.remainingCapacity}` : ""}`}
              className="group inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-signal-soft px-2.5 text-sm font-semibold text-ink ring-1 ring-inset ring-[#b5dc3a]/60 transition-colors hover:bg-signal"
            >
              <span className="tabular">{formatTime(s.startAt)}</span>
              {r.facility.resources.length > 1 && <span className="max-w-[7rem] truncate text-xs font-normal text-ink-muted group-hover:text-ink">{res.name.replace(/^Sala /, "")}</span>}
              {capacity && <span className="text-xs font-normal text-ink-muted group-hover:text-ink">{s.remainingCapacity} m.</span>}
            </button>
          </li>
        );
      })}
      {slots.length > max && (
        <li>
          <Link
            href={`/app/facility/${r.facility.id}`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-lg px-2.5 text-sm font-medium text-brand hover:bg-brand-soft"
          >
            +{slots.length - max} więcej
          </Link>
        </li>
      )}
    </ul>
  );
}

/** Rodzaj obiektu tylko, gdy nie wynika z nazwy („Sala gimnastyczna SP 104” → bez powtórzenia). */
function kindLabel(f: Facility): string | null {
  const k = FACILITY_KIND_LABEL[f.kind as keyof typeof FACILITY_KIND_LABEL];
  return k && !norm(f.name).includes(norm(k.split(" ")[0])) ? k : null;
}

function priceLine(r: Result): string | null {
  if (!r.slots?.length) {
    const min = Math.min(...r.facility.resources.map((x) => x.priceGrossGrosze));
    return min === 0 ? "Bezpłatnie" : `od ${formatPrice(min)}`;
  }
  const min = Math.min(...r.slots.map((s) => s.priceGrosze));
  return min === 0 ? "Bezpłatnie" : `od ${formatPrice(min)}`;
}

function ResultRow({
  r,
  partySize,
  selected,
  onSelect,
  onPick,
  refCb,
}: {
  r: Result;
  partySize: number;
  selected: boolean;
  onSelect: () => void;
  onPick: (c: SlotChoice) => void;
  refCb: (el: HTMLLIElement | null) => void;
}) {
  const photo = facilityPhoto(r.facility);
  const sports = [...new Set(r.facility.resources.flatMap((x) => x.sports))].map((s) => SPORT_LABEL[s] ?? s);
  const available = !!r.slots?.length;
  const perPerson = r.facility.resources.every((x) => x.mode === "CAPACITY");
  return (
    <li
      ref={refCb}
      data-testid={`facility-${r.facility.id}`}
      aria-current={selected || undefined}
      className={cn("relative transition-colors", selected ? "bg-brand-soft/70" : "hover:bg-surface/70", !available && "opacity-[.92]")}
    >
      {selected && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-brand" />}
      <div className="flex gap-3.5 px-4 py-4 sm:gap-4 sm:px-5">
        <button type="button" onClick={onSelect} className="relative h-[88px] w-[88px] shrink-0 overflow-hidden rounded-xl sm:h-28 sm:w-36" aria-label={`Pokaż ${r.facility.name} na mapie`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.src} alt="" loading="lazy" className={cn("size-full object-cover", !available && "grayscale-[60%]")} style={{ objectPosition: photo.position }} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold leading-snug">
                <Link href={`/app/facility/${r.facility.id}`} className="hover:underline">
                  {r.facility.name.replace(/\s*\(demo\)$/, "")}
                </Link>
              </h2>
              <p className="truncate text-sm text-ink-muted">
                {[
                  kindLabel(r.facility),
                  r.school?.district.replace(/\s*\(fikc\.\)/, "") ?? r.facility.addressLabel,
                  r.distanceKm !== undefined ? `${r.distanceKm.toLocaleString("pl-PL", { maximumFractionDigits: 1 })} km` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p className="text-sm font-semibold text-ink sm:hidden">
                {priceLine(r)} <span className="font-normal text-ink-subtle">{perPerson ? "/ os." : "/ termin"}</span>
              </p>
            </div>
            <p className="hidden shrink-0 text-right text-sm leading-tight sm:block">
              <span className="block font-semibold text-ink">{priceLine(r)}</span>
              <span className="text-xs text-ink-subtle">{perPerson ? "za osobę" : "za termin"}</span>
            </p>
          </div>
          <p className="mt-1 truncate text-sm text-ink-subtle">{sports.join(" · ")}</p>
          <div className="mt-2.5">
            {r.blocker ? (
              <p className="text-sm text-ink-muted">{r.blocker}</p>
            ) : r.slots === null ? (
              <p className="text-sm text-ink-muted">Nie udało się sprawdzić terminów.</p>
            ) : available ? (
              <SlotChips r={r} partySize={partySize} onPick={onPick} />
            ) : (
              <p className="text-sm text-ink-muted">Brak wolnych terminów w tym dniu</p>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

function SelectedCard({ r, partySize, onPick, onClose }: { r: Result; partySize: number; onPick: (c: SlotChoice) => void; onClose: () => void }) {
  const photo = facilityPhoto(r.facility);
  return (
    <div className="overflow-hidden rounded-2xl bg-surface shadow-pop">
      <div className="flex gap-3 p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo.src} alt="" className="h-20 w-24 shrink-0 rounded-xl object-cover" style={{ objectPosition: photo.position }} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <Link href={`/app/facility/${r.facility.id}`} className="font-display text-base font-semibold leading-snug hover:underline">
              {r.facility.name.replace(/\s*\(demo\)$/, "")}
            </Link>
            <button type="button" onClick={onClose} aria-label="Zamknij" className="-mr-1 -mt-1 grid size-8 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-sunken">
              ✕
            </button>
          </div>
          <p className="text-sm text-ink-muted">
            {r.school?.district.replace(/\s*\(fikc\.\)/, "")} · {priceLine(r)}
          </p>
        </div>
      </div>
      <div className="border-t border-line px-3 py-2.5">
        {r.blocker ? <p className="text-sm text-ink-muted">{r.blocker}</p> : r.slots?.length ? <SlotChips r={r} partySize={partySize} onPick={onPick} max={3} /> : <p className="text-sm text-ink-muted">Brak wolnych terminów w tym dniu</p>}
      </div>
    </div>
  );
}
