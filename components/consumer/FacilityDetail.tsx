"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import {
  addDaysYmd,
  formatDuration,
  formatPrice,
  formatRange,
  formatTime,
  formatYmd,
  getApi,
  plural,
  SPORT_LABEL,
  warsawDayRange,
  warsawMinutes,
  warsawYmd,
  type Facility,
  type Resource,
  type Slot,
} from "@/lib/client";
import { useCatalog } from "@/lib/client/catalog";
import { useQuery } from "@/lib/client/hooks";
import { usePublicSession } from "../auth/PublicSession";
import { facilityPhoto } from "../discover/photos";
import { FacilityMap } from "../map/FacilityMap";
import { bookingBlocker } from "./rules";
import { cn } from "../ui/cn";
import { bookingHref } from "./booking-link";

const PARTS = [
  { label: "Rano", from: 0, to: 12 * 60 },
  { label: "Po południu", from: 12 * 60, to: 17 * 60 },
  { label: "Wieczorem", from: 17 * 60, to: 24 * 60 },
];
const title = (f: Facility) => f.name.replace(/\s*\(demo\)$/, "");

/** Opis trybu rezerwacji językiem mieszkańca — boisko na wyłączność ≠ miejsce na torze. */
function modeCopy(r: Resource) {
  return r.mode === "CAPACITY"
    ? { head: "Miejsca w sesji", body: `Dzielisz przestrzeń z innymi — do ${r.capacity} osób w terminie. Płacisz za osobę.`, price: `${formatPrice(r.priceGrossGrosze)} / os.` }
    : { head: "Na wyłączność", body: `Cała przestrzeń tylko dla Twojej grupy — do ${r.capacity} osób.`, price: r.priceGrossGrosze === 0 ? "bezpłatnie" : `${formatPrice(r.priceGrossGrosze)} / termin` };
}

export function FacilityDetail({ id }: { id: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const { user, serverNow, status } = usePublicSession();
  const catalog = useCatalog();
  const today = warsawYmd(new Date(serverNow()));
  const [day, setDay] = useState(params.get("dzien") ?? today);
  const [people, setPeople] = useState(Number(params.get("osoby") ?? 0) || 2);
  const [resourceId, setResourceId] = useState<string | "any">("any");
  const [picked, setPicked] = useState<Slot | null>(null);

  const facility = catalog.data?.facilityById.get(id);
  const school = facility ? catalog.data?.schoolById.get(facility.schoolId) : undefined;
  const blocker = facility ? bookingBlocker(facility, user, people) : null;
  const week = useMemo(() => ({ from: warsawDayRange(today).from, to: warsawDayRange(addDaysYmd(today, 7)).from }), [today]);

  const avail = useQuery((signal) => getApi().availability({ facilityId: id, from: week.from, to: week.to, partySize: people }, signal), [id, week.from, people], {
    enabled: !!facility && !blocker && status === "ready",
  });

  if (catalog.loading) return <div className="h-96 animate-pulse rounded-3xl bg-sunken" role="status" aria-label="Ładowanie obiektu" />;
  if (!facility)
    return (
      <div className="py-16 text-center">
        <h1 className="font-display text-2xl font-semibold">Nie znaleźliśmy tego obiektu</h1>
        <Link href="/" className="mt-3 inline-block font-medium text-brand underline">
          Wróć do wyszukiwania
        </Link>
      </div>
    );

  const photo = facilityPhoto(facility);
  const slots = (avail.data?.items ?? []).filter((s) => resourceId === "any" || s.resourceId === resourceId);
  const daySlots = slots.filter((s) => warsawYmd(s.startAt) === day);
  const countByDay = (d: string) => slots.filter((s) => warsawYmd(s.startAt) === d).length;
  const sports = [...new Set(facility.resources.flatMap((r) => r.sports))].map((s) => SPORT_LABEL[s] ?? s);
  const a11y = facility.accessibility ?? {};
  const pickedRes = picked ? facility.resources.find((r) => r.id === picked.resourceId) : undefined;
  const nextFree = !daySlots.length ? slots.find((s) => warsawYmd(s.startAt) > day) : undefined;

  const bookingPanel = (
    <div className="space-y-5">
      {facility.resources.length > 1 && (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Co rezerwujesz?</legend>
          <div className="grid gap-2">
            {[{ id: "any" as const, label: "Pokaż wszystko", sub: "wszystkie przestrzenie obiektu" }, ...facility.resources.map((r) => ({ id: r.id, label: r.name, sub: `${modeCopy(r).head.toLowerCase()} · ${modeCopy(r).price}` }))].map((o) => (
              <label key={o.id} className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5", resourceId === o.id ? "border-ink bg-canvas" : "border-line hover:border-line-strong")}>
                <input type="radio" name="resource" className="size-4 accent-brand" checked={resourceId === o.id} onChange={() => (setResourceId(o.id), setPicked(null))} />
                <span>
                  <span className="block text-[15px] font-medium">{o.label}</span>
                  <span className="text-sm text-ink-muted">{o.sub}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="flex items-center justify-between">
        <span id="ppl" className="text-sm font-semibold">
          Ile osób?
        </span>
        <div className="flex items-center gap-2" role="group" aria-labelledby="ppl">
          <button type="button" aria-label="Mniej osób" onClick={() => (setPeople((n) => Math.max(1, n - 1)), setPicked(null))} className="grid size-9 place-items-center rounded-full border border-line-strong hover:bg-sunken">
            −
          </button>
          <span className="w-8 text-center font-display text-xl font-semibold tabular" aria-live="polite">
            {people}
          </span>
          <button type="button" aria-label="Więcej osób" onClick={() => (setPeople((n) => Math.min(30, n + 1)), setPicked(null))} className="grid size-9 place-items-center rounded-full border border-line-strong hover:bg-sunken">
            +
          </button>
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-semibold">Kiedy?</p>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 scrollbar-thin" role="radiogroup" aria-label="Dzień">
          {Array.from({ length: 7 }, (_, i) => addDaysYmd(today, i)).map((d, i) => {
            const n = avail.data ? countByDay(d) : null;
            const on = d === day;
            const date = new Date(`${d}T12:00:00Z`);
            return (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`${formatYmd(d)}${n !== null ? `, ${plural(n, "wolny termin", "wolne terminy", "wolnych terminów")}` : ""}`}
                onClick={() => (setDay(d), setPicked(null))}
                className={cn("flex min-w-[54px] shrink-0 flex-col items-center rounded-xl border px-2 py-1.5", on ? "border-ink bg-ink text-white" : "border-line bg-surface hover:border-line-strong", n === 0 && !on && "opacity-60")}
              >
                <span className={cn("text-[11px] uppercase", on ? "text-white/75" : "text-ink-subtle")}>
                  {i === 0 ? "Dziś" : i === 1 ? "Jutro" : date.toLocaleDateString("pl-PL", { weekday: "short", timeZone: "UTC" }).replace(".", "")}
                </span>
                <span className="font-display text-lg font-semibold leading-tight">{date.getUTCDate()}</span>
                <span aria-hidden="true" className={cn("mt-0.5 size-1.5 rounded-full", n ? (on ? "bg-signal" : "bg-brand") : "bg-transparent")} />
              </button>
            );
          })}
        </div>
      </div>

      <div>
        {blocker ? (
          <p className="rounded-xl bg-warn-soft p-3 text-sm">{blocker}</p>
        ) : avail.loading ? (
          <div className="grid grid-cols-3 gap-2" role="status" aria-label="Ładowanie godzin">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-11 animate-pulse rounded-lg bg-sunken" />
            ))}
          </div>
        ) : avail.error ? (
          <p className="text-sm text-danger">
            Nie udało się pobrać godzin.{" "}
            <button type="button" onClick={avail.refetch} className="font-medium underline">
              Spróbuj ponownie
            </button>
          </p>
        ) : daySlots.length === 0 ? (
          <div className="rounded-xl bg-canvas p-4 text-sm">
            <p>Brak wolnych godzin {formatYmd(day)} dla {plural(people, "osoby", "osób", "osób")}.</p>
            {nextFree && (
              <button type="button" onClick={() => setDay(warsawYmd(nextFree.startAt))} className="mt-2 font-medium text-brand hover:underline">
                Najbliższy wolny: {formatYmd(warsawYmd(nextFree.startAt))}, {formatTime(nextFree.startAt)} →
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {PARTS.map((p) => {
              const list = daySlots.filter((s) => {
                const m = warsawMinutes(s.startAt);
                return m >= p.from && m < p.to;
              });
              if (!list.length) return null;
              return (
                <div key={p.label}>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">{p.label}</p>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {list.map((s) => {
                      const res = facility.resources.find((r) => r.id === s.resourceId)!;
                      const on = picked?.startAt === s.startAt && picked.resourceId === s.resourceId;
                      return (
                        <button
                          key={s.resourceId + s.startAt}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setPicked(s)}
                          data-testid="slot"
                          data-start-at={s.startAt}
                          data-resource-id={s.resourceId}
                          aria-label={`${formatRange(s.startAt, s.endAt)}, ${res.name}${res.mode === "CAPACITY" ? `, wolnych miejsc ${s.remainingCapacity}` : ""}`}
                          className={cn(
                            "flex min-h-11 flex-col items-center justify-center rounded-lg border px-1 py-1.5 leading-tight transition-colors",
                            on ? "border-ink bg-ink text-white" : "border-[#b5dc3a]/70 bg-signal-soft hover:bg-signal",
                          )}
                        >
                          <span className="font-semibold tabular">{formatTime(s.startAt)}</span>
                          {(resourceId === "any" && facility.resources.length > 1) || res.mode === "CAPACITY" ? (
                            <span className={cn("max-w-full truncate text-[11px]", on ? "text-white/80" : "text-ink-muted")}>
                              {res.mode === "CAPACITY" ? `${s.remainingCapacity} miejsc` : res.name.replace(/^Sala /, "")}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  const summary = picked && pickedRes && (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0 text-sm">
        <p className="truncate font-semibold">
          {formatYmd(warsawYmd(picked.startAt))}, {formatRange(picked.startAt, picked.endAt)}
        </p>
        <p className="truncate text-ink-muted">
          {pickedRes.name} · {plural(people, "osoba", "osoby", "osób")} · <span className="font-semibold text-ink">{picked.priceGrosze === 0 ? "bezpłatnie" : formatPrice(picked.priceGrosze)}</span>
        </p>
      </div>
      <button
        type="button"
        onClick={() => router.push(bookingHref(facility.id, picked, people))}
        className="h-12 shrink-0 rounded-full bg-brand px-6 font-semibold text-white hover:bg-brand-hover"
        data-testid="continue-booking"
      >
        Dalej
      </button>
    </div>
  );

  return (
    <article className="pb-24 lg:pb-0">
      <Link href="/" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink" onClick={(e) => (window.history.length > 1 ? (e.preventDefault(), router.back()) : undefined)}>
        ← Wyniki wyszukiwania
      </Link>

      <div className="relative overflow-hidden rounded-3xl">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo.src} alt="" className="h-56 w-full object-cover sm:h-80" style={{ objectPosition: photo.position }} />
        <span className="absolute bottom-2 right-3 rounded bg-ink/60 px-1.5 py-0.5 text-[10px] text-white">
          Zdjęcie poglądowe · {photo.credit}
        </span>
      </div>

      <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-9">
          <header>
            <p className="text-sm text-ink-muted">{school?.district.replace(/\s*\(fikc\.\)/, "")} · {facility.addressLabel}</p>
            <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight tracking-tight sm:text-4xl">{title(facility)}</h1>
            <p className="mt-2 text-[15px] text-ink-muted">{sports.join(" · ")}</p>
            {facility.status !== "ACTIVE" && <p className="mt-3 rounded-xl bg-warn-soft p-3 text-sm">{facility.statusReason ?? "Obiekt jest chwilowo niedostępny."}</p>}
          </header>

          <section aria-labelledby="what">
            <h2 id="what" className="text-xl font-semibold">
              Co możesz zarezerwować
            </h2>
            <ul className="mt-3 divide-y divide-line">
              {facility.resources.map((r) => {
                const c = modeCopy(r);
                return (
                  <li key={r.id} className="flex items-start justify-between gap-4 py-3">
                    <div>
                      <p className="font-medium">{r.name}</p>
                      <p className="text-sm text-ink-muted">
                        {c.head}: {c.body} Termin trwa {formatDuration(r.durationMinutes)}.
                      </p>
                    </div>
                    <p className="shrink-0 font-semibold">{c.price}</p>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-labelledby="enter">
            <h2 id="enter" className="text-xl font-semibold">
              Jak wejść
            </h2>
            <ol className="mt-3 space-y-2 text-[15px]">
              <li>
                <span className="font-medium">1.</span> Bilet otwiera tylko: {facility.zones.map((z) => z.name.toLowerCase()).join(", ")} — bez wstępu do pozostałej części szkoły.
              </li>
              <li>
                <span className="font-medium">2.</span> 15 minut przed startem w bilecie pojawi się przycisk „Otwórz wejście”.
              </li>
              <li>
                <span className="font-medium">3.</span> Gdy zamek nie odpowiada, pokaż kod biletu obsłudze obiektu.
              </li>
            </ol>
            {facility.rules.requiresStaff && <p className="mt-3 text-sm text-ink-muted">Zajęcia odbywają się wyłącznie przy dyżurze ratownika.</p>}
          </section>

          <section aria-labelledby="rules" className="grid gap-6 sm:grid-cols-2">
            <div>
              <h2 id="rules" className="text-xl font-semibold">
                Zasady
              </h2>
              <ul className="mt-3 space-y-1.5 text-[15px] text-ink-muted">
                {school && (
                  <li>
                    Dla mieszkańców: dni robocze {school.rules.weekdayFrom}–{school.rules.weekdayTo}
                    {school.rules.weekendFrom ? `, weekendy ${school.rules.weekendFrom}–${school.rules.weekendTo}` : ", weekendy zamknięte"}
                  </li>
                )}
                {school && <li>Rezerwacja najpóźniej {plural(school.rules.minNoticeHours, "godzinę", "godziny", "godzin")} przed startem</li>}
                {facility.rules.bufferMinutes > 0 && <li>{facility.rules.bufferMinutes} min przerwy między grupami</li>}
                {facility.rules.bookingMode === "GROUPS_ONLY" && <li>Tylko zarejestrowane grupy sportowe</li>}
                <li>Szkoła ma pierwszeństwo — jej zajęcia nie pojawiają się w wolnych terminach</li>
                {school?.rules.notes && <li>{school.rules.notes}</li>}
              </ul>
            </div>
            <div>
              <h2 className="text-xl font-semibold">Udogodnienia</h2>
              <ul className="mt-3 space-y-1.5 text-[15px] text-ink-muted">
                <li>{a11y.stepFreeAccess === true ? "Wejście bez schodów" : a11y.stepFreeAccess === false ? "Wejście ze schodami" : "Brak informacji o schodach"}</li>
                {a11y.accessibleToilet === true && <li>Toaleta dla osób z niepełnosprawnościami</li>}
                {a11y.elevator === true && <li>Winda</li>}
                {facility.zones.some((z) => /szatni/i.test(z.name)) && <li>Szatnia</li>}
                {typeof a11y.notes === "string" && <li>{a11y.notes}</li>}
              </ul>
            </div>
          </section>

          {facility.coordinates && (
            <section aria-labelledby="where">
              <h2 id="where" className="text-xl font-semibold">
                Gdzie to jest
              </h2>
              <p className="mt-1 text-sm text-ink-muted">{facility.addressLabel} · lokalizacja poglądowa (dane demonstracyjne)</p>
              <FacilityMap
                points={[{ id: facility.id, lat: facility.coordinates.lat, lng: facility.coordinates.lng, label: title(facility).split(" ").slice(0, 2).join(" "), title: title(facility), state: "free" }]}
                selectedId={facility.id}
                className="mt-3 h-64 rounded-2xl"
                ariaLabel={`Mapa: ${title(facility)}`}
              />
            </section>
          )}
        </div>

        {/* panel rezerwacji: przypięty na desktopie */}
        <aside className="lg:sticky lg:top-6 lg:self-start" aria-label="Rezerwacja">
          <div className="rounded-3xl bg-surface p-5 shadow-pop ring-1 ring-line sm:p-6">
            <h2 className="font-display text-xl font-semibold">Wybierz termin</h2>
            <p className="mb-4 text-sm text-ink-muted">Pokazujemy tylko faktycznie wolne godziny.</p>
            {bookingPanel}
            {summary && <div className="mt-5 hidden border-t border-line pt-4 lg:block">{summary}</div>}
          </div>
        </aside>
      </div>

      {/* pasek podsumowania na telefonie */}
      {summary && <div className="safe-bottom fixed inset-x-0 bottom-16 z-30 border-t border-line bg-surface px-4 py-3 shadow-pop sm:bottom-0 lg:hidden">{summary}</div>}
    </article>
  );
}

