"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addDaysYmd,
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
import { usePublicSession } from "../auth/PublicSession";
import { facilityPhoto } from "../discover/photos";
import { FacilityMap, type MapPoint } from "../map/FacilityMap";
import { bookingBlocker } from "./rules";
import { cn } from "../ui/cn";
import { bookingHref, facilityHref } from "./booking-link";
import { usePrefs, type Prefs } from "./prefs";

type DayPart = "all" | "morning" | "afternoon" | "evening";
const DAY_PARTS: { value: DayPart; label: string; from: number; to: number }[] = [
  { value: "all", label: "Cały dzień", from: 0, to: 24 * 60 },
  { value: "morning", label: "Rano", from: 0, to: 12 * 60 },
  { value: "afternoon", label: "Po południu", from: 12 * 60, to: 17 * 60 },
  { value: "evening", label: "Wieczorem", from: 17 * 60, to: 24 * 60 },
];
const BUDGETS = [
  { value: "", label: "Dowolny budżet" },
  { value: "0", label: "Tylko bezpłatne" },
  { value: "2000", label: "do 20 zł" },
  { value: "5000", label: "do 50 zł" },
  { value: "10000", label: "do 100 zł" },
];

interface Row {
  facility: Facility;
  school?: School;
  /** wszystkie wolne sloty na 7 dni (null = nie da się zarezerwować / błąd) */
  week: Slot[] | null;
  /** sloty po filtrach w wybranym dniu */
  day: Slot[];
  blocker: string | null;
  distanceKm?: number;
  sportsMatch: boolean;
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l");
const district = (s?: School) => s?.district.replace(/\s*\(fikc\.\)/, "") ?? "";
const title = (f: Facility) => f.name.replace(/\s*\(demo\)$/, "");
function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180;
  const s = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(s));
}
const fmtKm = (n: number) => `${n.toLocaleString("pl-PL", { maximumFractionDigits: 1 })} km`;

/**
 * Odkrywanie (publiczne). „Czego szukasz?” → najlepsze dopasowania z uzasadnieniem → lista ↔ mapa.
 * Dostępność pobierana raz na 7 dni (GET /availability, publiczne) — alternatywne dni bez kolejnych zapytań.
 * Filtry w adresie URL (powrót z obiektu zachowuje wyszukiwanie).
 */
export function Discover() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, serverNow, status } = usePublicSession();
  const catalog = useCatalog();
  const { prefs, save: savePrefs, dismissed, dismiss, loaded: prefsLoaded } = usePrefs();
  const now = serverNow();
  const today = warsawYmd(new Date(now));

  // ---- stan wyszukiwania (zainicjowany z URL) ----
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [sport, setSport] = useState<string | null>(params.get("sport"));
  const [day, setDay] = useState(params.get("dzien") ?? today);
  const [part, setPart] = useState<DayPart>((params.get("pora") as DayPart) ?? "all");
  const [people, setPeople] = useState(Number(params.get("osoby") ?? 0) || 2);
  const [budget, setBudget] = useState(params.get("budzet") ?? "");
  const [stepFree, setStepFree] = useState(params.get("bez-schodow") === "1");
  const [view, setView] = useState<"list" | "map">("list");
  const [selected, setSelected] = useState<string | null>(null);
  const [geo, setGeo] = useState<{ state: "off" | "asking" | "on" | "denied"; pos?: { lat: number; lng: number } }>({ state: "off" });
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const appliedPrefs = useRef(false);

  // preferencje z onboardingu ustawiają punkt startowy — tylko gdy URL nie mówi inaczej
  useEffect(() => {
    if (!prefsLoaded || appliedPrefs.current || !prefs) return;
    appliedPrefs.current = true;
    if (!params.get("sport") && prefs.sports.length === 1) setSport(prefs.sports[0]);
    if (!params.get("osoby") && prefs.mode) setPeople(prefs.mode === "group" ? 10 : 1);
    if (prefs.stepFree && !params.get("bez-schodow")) setStepFree(true);
  }, [prefsLoaded, prefs, params]);

  // filtry → URL (bez przeładowania)
  useEffect(() => {
    const q = new URLSearchParams();
    if (query) q.set("q", query);
    if (sport) q.set("sport", sport);
    if (day !== today) q.set("dzien", day);
    if (part !== "all") q.set("pora", part);
    if (people !== 2) q.set("osoby", String(people));
    if (budget) q.set("budzet", budget);
    if (stepFree) q.set("bez-schodow", "1");
    const s = q.toString();
    window.history.replaceState(null, "", s ? `/?${s}` : "/");
  }, [query, sport, day, part, people, budget, stepFree, today]);

  const facilities = useMemo(() => catalog.data?.facilities ?? [], [catalog.data]);
  const weekRange = useMemo(() => ({ from: warsawDayRange(today).from, to: warsawDayRange(addDaysYmd(today, 7)).from }), [today]);

  const avail = useQuery(
    async (signal) =>
      new Map(
        await Promise.all(
          facilities.map(async (f) => {
            if (bookingBlocker(f, user, people)) return [f.id, null] as const;
            try {
              return [f.id, (await getApi().availability({ facilityId: f.id, from: weekRange.from, to: weekRange.to, partySize: people }, signal)).items] as const;
            } catch {
              return [f.id, null] as const;
            }
          }),
        ),
      ),
    [facilities.length, weekRange.from, people, user?.id],
    { enabled: facilities.length > 0 && status === "ready" },
  );

  const sports = useMemo(() => [...new Set(facilities.flatMap((f) => f.resources.flatMap((r) => r.sports)))].sort((a, b) => (SPORT_LABEL[a] ?? a).localeCompare(SPORT_LABEL[b] ?? b)), [facilities]);

  const slotPasses = useCallback(
    (f: Facility, s: Slot, d: string, p: DayPart) => {
      const range = DAY_PARTS.find((x) => x.value === p)!;
      const m = warsawMinutes(s.startAt);
      if (warsawYmd(s.startAt) !== d || m < range.from || m >= range.to) return false;
      if (budget !== "" && s.priceGrosze > Number(budget)) return false;
      if (sport && !f.resources.find((r) => r.id === s.resourceId)?.sports.includes(sport)) return false;
      return true;
    },
    [budget, sport],
  );

  const rows: Row[] = useMemo(() => {
    const q = norm(query.trim());
    return facilities
      .map((f) => {
        const school = catalog.data?.schoolById.get(f.schoolId);
        const week = avail.data?.get(f.id) ?? null;
        return {
          facility: f,
          school,
          week,
          day: (week ?? []).filter((s) => slotPasses(f, s, day, part)),
          blocker: bookingBlocker(f, user, people),
          distanceKm: geo.pos && f.coordinates ? km(geo.pos, f.coordinates) : undefined,
          sportsMatch: !sport || f.resources.some((r) => r.sports.includes(sport)),
        };
      })
      .filter((r) => {
        if (!r.sportsMatch) return false;
        if (stepFree && r.facility.accessibility?.stepFreeAccess !== true) return false;
        if (q) {
          const hay = norm([r.facility.name, district(r.school), r.school?.name, ...r.facility.resources.flatMap((x) => x.sports.map((s) => SPORT_LABEL[s] ?? s))].join(" "));
          if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const rank = (r: Row) => (r.day.length ? 0 : r.blocker ? 2 : 1);
        if (rank(a) !== rank(b)) return rank(a) - rank(b);
        if (a.distanceKm !== undefined && b.distanceKm !== undefined) return a.distanceKm - b.distanceKm;
        return (a.day[0]?.startAt ?? "~").localeCompare(b.day[0]?.startAt ?? "~");
      });
  }, [facilities, catalog.data, avail.data, day, part, user, people, geo.pos, sport, stepFree, query, slotPasses]);

  // ---- dopasowanie: najlepsze terminy z uzasadnieniem (ranking jawny, nie „czarna skrzynka”) ----
  const matches = useMemo(() => {
    const prefSports = new Set(prefs?.sports ?? []);
    const cands = rows.flatMap((r) =>
      r.day.map((s) => {
        const res = r.facility.resources.find((x) => x.id === s.resourceId)!;
        const reasons: string[] = [];
        let score = 0;
        const sportHit = sport ? res.sports.includes(sport) : res.sports.some((x) => prefSports.has(x));
        if (sportHit) {
          score += 3;
          reasons.push(SPORT_LABEL[sport ?? res.sports.find((x) => prefSports.has(x))!] ?? "Twój sport");
        }
        if (prefs?.district && district(r.school) === prefs.district) {
          score += 2;
          reasons.push("w Twojej okolicy");
        }
        if (r.distanceKm !== undefined) {
          score += Math.max(0, 3 - r.distanceKm / 2);
          reasons.push(fmtKm(r.distanceKm));
        }
        if (part !== "all") reasons.push("w wybranych godzinach");
        if (s.priceGrosze === 0) {
          score += 1;
          reasons.push("bezpłatnie");
        }
        score -= (Date.parse(s.startAt) - now) / (24 * 3600_000) / 4; // wcześniej = lepiej
        return { r, s, res, score, reasons };
      }),
    );
    return cands.sort((a, b) => b.score - a.score || a.s.startAt.localeCompare(b.s.startAt)).slice(0, 3);
  }, [rows, sport, prefs, part, now]);

  const slotCount = rows.reduce((n, r) => n + r.day.length, 0);
  const loading = catalog.loading || status === "loading" || (avail.loading && !avail.data);

  // ---- brak dopasowań: dlaczego + realne alternatywy ----
  const explain = useMemo(() => {
    if (loading || slotCount > 0) return null;
    const sportName = sport ? (SPORT_LABEL[sport] ?? sport) : null;
    if (sport && !facilities.some((f) => f.resources.some((r) => r.sports.includes(sport))))
      return { why: `Żaden obiekt w pilotażu nie oferuje dyscypliny „${sportName}”.`, alts: [] as { label: string; apply: () => void }[] };
    const open = rows.filter((r) => !r.blocker);
    const closedWhy = rows.filter((r) => r.blocker).map((r) => `${title(r.facility)}: ${r.blocker}`);
    const otherDays = [1, 2, 3, 4, 5, 6]
      .map((i) => addDaysYmd(day, i))
      .filter((d) => d <= addDaysYmd(today, 6))
      .map((d) => ({ d, n: open.reduce((n, r) => n + (r.week ?? []).filter((s) => slotPasses(r.facility, s, d, part)).length, 0) }))
      .filter((x) => x.n > 0)
      .slice(0, 3);
    const otherParts = part !== "all" ? open.reduce((n, r) => n + (r.week ?? []).filter((s) => slotPasses(r.facility, s, day, "all")).length, 0) : 0;
    const alts: { label: string; apply: () => void }[] = [
      ...otherDays.map((x) => ({ label: `${formatYmd(x.d)} — ${plural(x.n, "wolny termin", "wolne terminy", "wolnych terminów")}`, apply: () => setDay(x.d) })),
      ...(otherParts ? [{ label: `Ten dzień, inne godziny — ${plural(otherParts, "termin", "terminy", "terminów")}`, apply: () => setPart("all") }] : []),
      ...(budget ? [{ label: "Bez limitu ceny", apply: () => setBudget("") }] : []),
      ...(people > 2 ? [{ label: `Mniejsza grupa (${people - 2} os.)`, apply: () => setPeople(people - 2) }] : []),
    ];
    const why =
      open.length === 0
        ? closedWhy.length
          ? `Pasujące obiekty są teraz niedostępne. ${closedWhy.slice(0, 2).join(" ")}`
          : "Brak obiektów spełniających kryteria."
        : `W ${formatYmd(day).replace(/^\w+\.,\s*/, "")}${part !== "all" ? ` (${DAY_PARTS.find((x) => x.value === part)!.label.toLowerCase()})` : ""} wszystkie pasujące terminy są już zajęte${budget ? " lub droższe niż Twój budżet" : ""}.`;
    return { why, alts };
  }, [loading, slotCount, sport, facilities, rows, day, part, today, budget, people, slotPasses]);

  const points: MapPoint[] = rows
    .filter((r) => r.facility.coordinates)
    .map((r) => {
      const min = r.day.length ? Math.min(...r.day.map((s) => s.priceGrosze)) : null;
      const state: MapPoint["state"] = r.blocker ? "closed" : r.day.length ? "free" : "none";
      return {
        id: r.facility.id,
        lat: r.facility.coordinates!.lat,
        lng: r.facility.coordinates!.lng,
        label: state === "closed" ? "niedostępny" : state === "none" ? "zajęte" : min === 0 ? "0 zł" : formatPrice(min!).replace(",00", ""),
        title: `${title(r.facility)}: ${state === "free" ? plural(r.day.length, "wolny termin", "wolne terminy", "wolnych terminów") : state === "none" ? "brak wolnych terminów" : "niedostępny"}`,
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
      { timeout: 10_000, maximumAge: 300_000 },
    );
  }

  const go = (facilityId: string, s: Slot) => router.push(bookingHref(facilityId, s, people));
  const days = Array.from({ length: 7 }, (_, i) => addDaysYmd(today, i));
  const sel = rows.find((r) => r.facility.id === selected);
  const districts = [...new Set((catalog.data?.schools ?? []).map((s) => district(s)))].sort();

  return (
    <div className="relative min-h-full lg:grid lg:h-full lg:grid-cols-[minmax(440px,520px)_1fr] xl:grid-cols-[560px_1fr]">
      <section aria-label="Wyszukiwanie i wyniki" className={cn("min-h-0 lg:h-full lg:overflow-y-auto lg:border-r lg:border-line", view === "map" && "hidden lg:block")}>
        {/* ---- Czego szukasz? ---- */}
        <div className="border-b border-line bg-surface px-4 pb-4 pt-5 sm:px-6">
          <h1 className="font-display text-[26px] font-semibold leading-tight tracking-tight sm:text-[30px]">Gdzie dziś pograsz?</h1>
          <p className="mt-1 text-[15px] text-ink-muted">Szkolne boiska, sale i basen po lekcjach — sprawdź wolne terminy i zarezerwuj w minutę.</p>

          <label className="relative mt-4 block">
            <span className="sr-only">Szukaj obiektu, sportu lub dzielnicy</span>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-subtle" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Obiekt, sport lub dzielnica"
              className="h-12 w-full rounded-2xl border border-line-strong bg-canvas pl-11 pr-4 text-[15px] placeholder:text-ink-subtle focus-visible:border-brand focus-visible:bg-surface"
              data-testid="discover-search"
            />
          </label>

          <div className="mt-3 -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 scrollbar-thin sm:-mx-6 sm:px-6" role="group" aria-label="Sport">
            {sports.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={sport === s}
                onClick={() => setSport((c) => (c === s ? null : s))}
                className={cn("h-9 shrink-0 rounded-full border px-3.5 text-sm", sport === s ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink hover:border-line-strong")}
              >
                {SPORT_LABEL[s] ?? s}
              </button>
            ))}
          </div>

          <div className="mt-3 -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 scrollbar-thin sm:-mx-6 sm:px-6" role="radiogroup" aria-label="Dzień">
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
                  className={cn("flex min-w-[56px] shrink-0 flex-col items-center rounded-xl border px-2 py-1.5", on ? "border-ink bg-ink text-white" : "border-line bg-surface hover:border-line-strong")}
                >
                  <span className={cn("text-[11px] uppercase tracking-wide", on ? "text-white/75" : "text-ink-subtle")}>
                    {i === 0 ? "Dziś" : i === 1 ? "Jutro" : date.toLocaleDateString("pl-PL", { weekday: "short", timeZone: "UTC" }).replace(".", "")}
                  </span>
                  <span className="font-display text-lg font-semibold leading-tight">{date.getUTCDate()}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-3 -mx-4 flex items-center gap-3 overflow-x-auto px-4 scrollbar-thin sm:-mx-6 sm:px-6">
            <div className="flex shrink-0 gap-1" role="radiogroup" aria-label="Pora dnia">
              {DAY_PARTS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  role="radio"
                  aria-checked={part === p.value}
                  onClick={() => setPart(p.value)}
                  className={cn("h-8 shrink-0 rounded-full px-3 text-sm", part === p.value ? "bg-brand-soft font-medium text-brand-ink" : "text-ink-muted hover:bg-sunken")}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <span aria-hidden="true" className="h-5 w-px shrink-0 bg-line-strong" />
            <div className="flex shrink-0 items-center gap-1.5 text-sm" role="group" aria-label="Liczba osób">
              <button type="button" aria-label="Mniej osób" onClick={() => setPeople((n) => Math.max(1, n - 1))} className="grid size-8 place-items-center rounded-full border border-line-strong hover:bg-sunken">
                −
              </button>
              <span className="min-w-[4.5rem] text-center tabular" aria-live="polite">
                {plural(people, "osoba", "osoby", "osób")}
              </span>
              <button type="button" aria-label="Więcej osób" onClick={() => setPeople((n) => Math.min(30, n + 1))} className="grid size-8 place-items-center rounded-full border border-line-strong hover:bg-sunken">
                +
              </button>
            </div>
          </div>

          <details className="group mt-3">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-brand">
              <span className="transition-transform group-open:rotate-90" aria-hidden="true">
                ›
              </span>
              Więcej: budżet, dostępność, odległość
              {(budget || stepFree || geo.state === "on") && <span className="rounded-full bg-brand px-1.5 text-xs text-white">{[budget, stepFree, geo.state === "on"].filter(Boolean).length}</span>}
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                <span className="mb-1 block font-medium">Budżet za termin</span>
                <select value={budget} onChange={(e) => setBudget(e.target.value)} className="h-10 w-full rounded-lg border border-line-strong bg-surface px-2">
                  {BUDGETS.map((b) => (
                    <option key={b.value} value={b.value}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="space-y-2 text-sm">
                <span className="block font-medium">Dostępność i odległość</span>
                <label className="flex items-center gap-2">
                  <input type="checkbox" className="size-4 accent-brand" checked={stepFree} onChange={(e) => setStepFree(e.target.checked)} />
                  Wejście bez schodów
                </label>
                <button type="button" onClick={locate} disabled={geo.state === "asking"} className="text-left font-medium text-brand hover:underline">
                  {geo.state === "on" ? "✓ Sortuję według odległości od Ciebie" : geo.state === "asking" ? "Przeglądarka pyta o zgodę…" : "Pokaż odległość ode mnie"}
                </button>
                {geo.state === "denied" && <p className="text-xs text-ink-muted">Bez zgody na lokalizację — sortujemy według najbliższego terminu.</p>}
              </div>
            </div>
          </details>
        </div>

        {/* ---- onboarding (opcjonalny, nie blokuje) ---- */}
        {prefsLoaded && !prefs && !dismissed && <Onboarding sports={sports} districts={districts} onSave={savePrefs} onSkip={dismiss} />}

        {/* ---- najlepiej pasuje ---- */}
        {!loading && matches.length > 0 && (
          <section aria-labelledby="best" className="px-4 pb-2 pt-5 sm:px-6">
            <h2 id="best" className="text-lg font-semibold">
              Najlepiej pasuje
            </h2>
            <ul className="mt-3 grid gap-2.5">
              {matches.map(({ r, s, res, reasons }) => (
                <li key={`${s.resourceId}${s.startAt}`}>
                  <button
                    type="button"
                    onClick={() => go(r.facility.id, s)}
                    className="flex w-full items-center gap-3 rounded-2xl bg-surface p-2.5 text-left shadow-card ring-1 ring-line transition hover:ring-brand"
                    data-testid="match"
                    data-start-at={s.startAt}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={facilityPhoto(r.facility).src} alt="" className="size-14 shrink-0 rounded-xl object-cover" style={{ objectPosition: facilityPhoto(r.facility).position }} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-[17px] font-semibold leading-tight">
                        {formatTime(s.startAt)} <span className="font-sans text-sm font-normal text-ink-muted">· {title(r.facility)}</span>
                      </span>
                      <span className="block truncate text-sm text-ink-muted">
                        {[res.name, ...reasons].filter(Boolean).slice(0, 4).join(" · ")}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-semibold">{s.priceGrosze === 0 ? "0 zł" : formatPrice(s.priceGrosze)}</span>
                      <span className="text-xs text-ink-subtle">{res.mode === "CAPACITY" ? `${people} os.` : "termin"}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* ---- wyniki ---- */}
        <section aria-labelledby="all" className="pt-4">
          <div className="flex items-baseline justify-between gap-2 px-4 sm:px-6">
            <h2 id="all" className="text-lg font-semibold">
              {loading ? "Szukam wolnych terminów…" : "Obiekty"}
            </h2>
            {!loading && (
              <p className="text-sm text-ink-muted" aria-live="polite" data-testid="search-summary">
                {formatYmd(day)} · {slotCount ? plural(slotCount, "wolny termin", "wolne terminy", "wolnych terminów") : "brak wolnych terminów"}
              </p>
            )}
          </div>

          {explain && (
            <div className="mx-4 mt-3 rounded-2xl bg-warn-soft p-4 sm:mx-6" role="status" data-testid="no-match">
              <p className="font-semibold">Nic nie pasuje dokładnie</p>
              <p className="mt-0.5 text-sm text-ink">{explain.why}</p>
              {explain.alts.length > 0 && (
                <>
                  <p className="mt-3 text-sm font-medium">Spróbuj:</p>
                  <ul className="mt-1.5 flex flex-wrap gap-2">
                    {explain.alts.map((a) => (
                      <li key={a.label}>
                        <button type="button" onClick={a.apply} className="h-9 rounded-full bg-surface px-3.5 text-sm font-medium shadow-card ring-1 ring-line hover:ring-ink">
                          {a.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          <ul className="mt-2 divide-y divide-line" aria-label="Lista obiektów">
            {loading
              ? [0, 1, 2].map((i) => (
                  <li key={i} className="flex gap-4 px-4 py-4 sm:px-6" aria-hidden="true">
                    <div className="size-24 shrink-0 animate-pulse rounded-xl bg-sunken" />
                    <div className="flex-1 space-y-2">
                      <div className="h-5 w-2/3 animate-pulse rounded bg-sunken" />
                      <div className="h-4 w-1/2 animate-pulse rounded bg-sunken" />
                      <div className="h-9 w-3/4 animate-pulse rounded bg-sunken" />
                    </div>
                  </li>
                ))
              : rows.map((r) => (
                  <ResultRow
                    key={r.facility.id}
                    r={r}
                    people={people}
                    dayYmd={day}
                    selected={selected === r.facility.id}
                    onSelect={() => select(r.facility.id, "list")}
                    onSlot={(s) => go(r.facility.id, s)}
                    refCb={(el) => (el ? rowRefs.current.set(r.facility.id, el) : rowRefs.current.delete(r.facility.id))}
                  />
                ))}
          </ul>
          {!loading && rows.length === 0 && !explain && (
            <div className="px-6 py-10 text-center">
              <p className="font-semibold">Brak obiektów dla „{query}”</p>
              <button type="button" className="mt-2 text-sm font-medium text-brand hover:underline" onClick={() => (setQuery(""), setSport(null))}>
                Wyczyść wyszukiwanie
              </button>
            </div>
          )}
          <p className="px-6 py-5 text-xs leading-relaxed text-ink-subtle">
            Obiekty, adresy i lokalizacje są demonstracyjne — nie oznaczają, że wskazane szkoły prowadzą takie rezerwacje. Zdjęcia poglądowe: Wikimedia Commons (licencje CC).
          </p>
        </section>
      </section>

      <section aria-label="Mapa" className={cn("lg:sticky lg:top-0 lg:block lg:h-full", view === "map" ? "absolute inset-0 z-10" : "hidden")}>
        <FacilityMap points={points} selectedId={selected} onSelect={(id) => select(id, "map")} userLocation={geo.pos ?? null} className="h-full w-full" ariaLabel="Mapa obiektów — wybierz znacznik" />
        {view === "map" && sel && (
          <div className="absolute inset-x-3 bottom-[72px] z-[600] sm:bottom-[84px] lg:hidden" data-testid="map-sheet">
            <MiniCard r={sel} people={people} dayYmd={day} onSlot={(s) => go(sel.facility.id, s)} onClose={() => setSelected(null)} />
          </div>
        )}
      </section>

      <button
        type="button"
        onClick={() => setView((v) => (v === "list" ? "map" : "list"))}
        className="fixed bottom-[calc(80px+env(safe-area-inset-bottom,0px))] left-1/2 z-30 inline-flex h-11 -translate-x-1/2 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-white shadow-pop sm:bottom-6 lg:hidden"
        data-testid="toggle-map"
      >
        {view === "list" ? "Pokaż mapę" : "Pokaż listę"}
      </button>
    </div>
  );
}

function Onboarding({ sports, districts, onSave, onSkip }: { sports: string[]; districts: string[]; onSave: (p: Prefs) => void; onSkip: () => void }) {
  const [p, setP] = useState<Prefs>({ sports: [], district: null, mode: null, stepFree: false });
  return (
    <section aria-labelledby="onb" className="mx-4 mt-5 rounded-2xl bg-night p-5 text-night-ink sm:mx-6" data-testid="onboarding">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="onb" className="text-lg font-semibold text-white">
            Dopasujmy wyniki do Ciebie
          </h2>
          <p className="text-sm text-night-muted">Kilka sekund, możesz pominąć. Zapisujemy tylko w tej przeglądarce.</p>
        </div>
        <button type="button" onClick={onSkip} className="shrink-0 text-sm text-night-muted hover:text-white hover:underline">
          Pomiń
        </button>
      </div>
      <fieldset className="mt-4">
        <legend className="mb-2 text-sm font-medium text-white">Co lubisz?</legend>
        <div className="flex flex-wrap gap-1.5">
          {sports.map((s) => {
            const on = p.sports.includes(s);
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                onClick={() => setP({ ...p, sports: on ? p.sports.filter((x) => x !== s) : [...p.sports, s] })}
                className={cn("h-8 rounded-full px-3 text-sm", on ? "bg-signal font-medium text-ink" : "bg-night-2 text-night-ink hover:bg-night-line")}
              >
                {SPORT_LABEL[s] ?? s}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-white">Okolica</span>
          <select value={p.district ?? ""} onChange={(e) => setP({ ...p, district: e.target.value || null })} className="h-10 w-full rounded-lg border border-night-line bg-night-2 px-2 text-night-ink">
            <option value="">Dowolna</option>
            {districts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="text-sm">
          <legend className="mb-1 block font-medium text-white">Z kim?</legend>
          <div className="flex gap-1.5">
            {(
              [
                ["solo", "Sam / we dwoje"],
                ["group", "Z drużyną"],
              ] as const
            ).map(([v, l]) => (
              <button key={v} type="button" aria-pressed={p.mode === v} onClick={() => setP({ ...p, mode: v })} className={cn("h-10 flex-1 rounded-lg px-2", p.mode === v ? "bg-signal font-medium text-ink" : "bg-night-2 hover:bg-night-line")}>
                {l}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-[#c9f04f]" checked={p.stepFree} onChange={(e) => setP({ ...p, stepFree: e.target.checked })} />
        Potrzebuję wejścia bez schodów
      </label>
      <button type="button" onClick={() => onSave(p)} className="mt-4 h-11 w-full rounded-full bg-signal font-semibold text-ink hover:bg-[#bfe63f] sm:w-auto sm:px-6" data-testid="onboarding-save">
        Pokaż dopasowane terminy
      </button>
    </section>
  );
}

function SlotButtons({ r, people, onSlot, max = 4 }: { r: Row; people: number; onSlot: (s: Slot) => void; max?: number }) {
  return (
    <ul className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 scrollbar-thin sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
      {r.day.slice(0, max).map((s) => {
        const res = r.facility.resources.find((x) => x.id === s.resourceId)!;
        const cap = res.mode === "CAPACITY";
        return (
          <li key={s.resourceId + s.startAt}>
            <button
              type="button"
              onClick={() => onSlot(s)}
              data-testid="slot"
              data-resource-id={s.resourceId}
              data-start-at={s.startAt}
              data-end-at={s.endAt}
              aria-label={`Zarezerwuj ${formatTime(s.startAt)}, ${res.name}, ${formatPrice(s.priceGrosze)}${cap ? `, wolnych miejsc ${s.remainingCapacity}` : ""}`}
              className="group inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-signal-soft px-2.5 text-sm font-semibold ring-1 ring-inset ring-[#b5dc3a]/60 hover:bg-signal"
            >
              <span className="tabular">{formatTime(s.startAt)}</span>
              {r.facility.resources.length > 1 && <span className="max-w-[7rem] truncate text-xs font-normal text-ink-muted group-hover:text-ink">{res.name.replace(/^Sala /, "")}</span>}
              {cap && <span className="text-xs font-normal text-ink-muted">{s.remainingCapacity} m.</span>}
            </button>
          </li>
        );
      })}
      {r.day.length > max && (
        <li>
          <Link href={facilityHref(r.facility.id, { partySize: people })} className="inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-lg px-2 text-sm font-medium text-brand hover:bg-brand-soft">
            +{r.day.length - max} więcej
          </Link>
        </li>
      )}
    </ul>
  );
}

function priceText(r: Row) {
  const pool = r.day.length ? r.day.map((s) => s.priceGrosze) : r.facility.resources.map((x) => x.priceGrossGrosze);
  const min = Math.min(...pool);
  return min === 0 ? "Bezpłatnie" : `od ${formatPrice(min)}`;
}

function ResultRow({
  r,
  people,
  dayYmd,
  selected,
  onSelect,
  onSlot,
  refCb,
}: {
  r: Row;
  people: number;
  dayYmd: string;
  selected: boolean;
  onSelect: () => void;
  onSlot: (s: Slot) => void;
  refCb: (el: HTMLLIElement | null) => void;
}) {
  const photo = facilityPhoto(r.facility);
  const sports = [...new Set(r.facility.resources.flatMap((x) => x.sports))].map((s) => SPORT_LABEL[s] ?? s);
  const perPerson = r.facility.resources.every((x) => x.mode === "CAPACITY");
  const nextOther = !r.day.length && r.week?.find((s) => warsawYmd(s.startAt) > dayYmd);
  return (
    <li ref={refCb} data-testid={`facility-${r.facility.id}`} aria-current={selected || undefined} className={cn("relative", selected ? "bg-brand-soft/70" : "hover:bg-canvas")}>
      {selected && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-brand" />}
      <div className="flex gap-3.5 px-4 py-4 sm:gap-4 sm:px-6">
        <button type="button" onClick={onSelect} className="size-[88px] shrink-0 overflow-hidden rounded-xl sm:h-28 sm:w-36" aria-label={`Pokaż ${title(r.facility)} na mapie`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.src} alt="" loading="lazy" className={cn("size-full object-cover", r.blocker && "grayscale")} style={{ objectPosition: photo.position }} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-display text-[17px] font-semibold leading-snug">
                <Link href={facilityHref(r.facility.id, { day: dayYmd, partySize: people })} className="hover:underline">
                  {title(r.facility)}
                </Link>
              </h3>
              <p className="truncate text-sm text-ink-muted">
                {[district(r.school), r.distanceKm !== undefined ? fmtKm(r.distanceKm) : null].filter(Boolean).join(" · ")}
              </p>
            </div>
            <p className="shrink-0 text-right text-sm leading-tight">
              <span className="block font-semibold">{priceText(r)}</span>
              <span className="text-xs text-ink-subtle">{perPerson ? "za osobę" : "za termin"}</span>
            </p>
          </div>
          <p className="mt-0.5 truncate text-sm text-ink-subtle">{sports.join(" · ")}</p>
          <div className="mt-2.5">
            {r.blocker ? (
              <p className="text-sm text-ink-muted">{r.blocker}</p>
            ) : r.week === null ? (
              <p className="text-sm text-ink-muted">Nie udało się sprawdzić terminów.</p>
            ) : r.day.length ? (
              <SlotButtons r={r} people={people} onSlot={onSlot} />
            ) : (
              <p className="text-sm text-ink-muted">
                Brak wolnych terminów w tym dniu
                {nextOther && (
                  <>
                    {" · "}
                    <Link href={facilityHref(r.facility.id, { day: warsawYmd(nextOther.startAt), partySize: people })} className="font-medium text-brand hover:underline">
                      najbliższy: {formatYmd(warsawYmd(nextOther.startAt))} {formatTime(nextOther.startAt)}
                    </Link>
                  </>
                )}
              </p>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

function MiniCard({ r, people, dayYmd, onSlot, onClose }: { r: Row; people: number; dayYmd: string; onSlot: (s: Slot) => void; onClose: () => void }) {
  const photo = facilityPhoto(r.facility);
  return (
    <div className="overflow-hidden rounded-2xl bg-surface shadow-pop">
      <div className="flex gap-3 p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo.src} alt="" className="h-20 w-24 shrink-0 rounded-xl object-cover" style={{ objectPosition: photo.position }} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <Link href={facilityHref(r.facility.id, { day: dayYmd, partySize: people })} className="font-display text-base font-semibold leading-snug hover:underline">
              {title(r.facility)}
            </Link>
            <button type="button" onClick={onClose} aria-label="Zamknij" className="-mr-1 -mt-1 grid size-8 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-sunken">
              ✕
            </button>
          </div>
          <p className="text-sm text-ink-muted">
            {district(r.school)} · {priceText(r)}
          </p>
        </div>
      </div>
      <div className="border-t border-line px-3 py-2.5">
        {r.blocker ? <p className="text-sm text-ink-muted">{r.blocker}</p> : r.day.length ? <SlotButtons r={r} people={people} onSlot={onSlot} max={3} /> : <p className="text-sm text-ink-muted">Brak wolnych terminów w tym dniu</p>}
      </div>
    </div>
  );
}
