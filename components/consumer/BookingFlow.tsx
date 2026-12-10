"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  formatLongDay,
  formatPrice,
  formatRange,
  formatTime,
  getApi,
  isApiError,
  newRequestId,
  plural,
  userMessage,
  warsawDayRange,
  warsawYmd,
  type Booking,
  type Facility,
  type Resource,
  type Slot,
  type User,
} from "@/lib/client";
import { useCatalog } from "@/lib/client/catalog";
import { useQuery } from "@/lib/client/hooks";
import { usePublicSession } from "../auth/PublicSession";
import { HoldCountdown } from "../booking/HoldCountdown";
import { facilityPhoto } from "../discover/photos";
import { Spinner } from "../ui/Spinner";
import { cn } from "../ui/cn";
import { bookingHref, facilityHref } from "./booking-link";

type Step = "details" | "payment" | "done";
const title = (f: Facility) => f.name.replace(/\s*\(demo\)$/, "");
const STEPS: { id: Step; label: string }[] = [
  { id: "details", label: "Szczegóły" },
  { id: "payment", label: "Płatność" },
  { id: "done", label: "Gotowe" },
];

function Progress({ step }: { step: Step }) {
  const idx = STEPS.findIndex((s) => s.id === step);
  return (
    <ol className="flex items-center gap-2 text-sm" aria-label="Postęp rezerwacji">
      {STEPS.map((s, i) => (
        <li key={s.id} className="flex items-center gap-2" aria-current={i === idx ? "step" : undefined}>
          <span className={cn("grid size-6 place-items-center rounded-full text-xs font-semibold", i < idx ? "bg-brand text-white" : i === idx ? "bg-ink text-white" : "bg-sunken text-ink-subtle")}>
            {i < idx ? "✓" : i + 1}
          </span>
          <span className={cn(i === idx ? "font-semibold" : "text-ink-muted")}>{s.label}</span>
          {i < STEPS.length - 1 && <span aria-hidden="true" className="mx-1 h-px w-6 bg-line-strong sm:w-10" />}
        </li>
      ))}
    </ol>
  );
}

/**
 * Lejek rezerwacji: Szczegóły (+ logowanie w miejscu) → Płatność (blokada 15 min) → Gotowe.
 * Kontekst w URL: obiekt, zasób, od, do, osoby; po blokadzie także `rezerwacja` (odświeżenie nie tworzy duplikatu).
 */
export function BookingFlow() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, status, skewMs } = usePublicSession();
  const catalog = useCatalog();

  const facilityId = params.get("obiekt") ?? "";
  const resourceId = params.get("zasob") ?? "";
  const startAt = params.get("od") ?? "";
  const endAt = params.get("do") ?? "";
  const people = Math.max(1, Number(params.get("osoby") ?? 1) || 1);
  const bookingId = params.get("rezerwacja");

  const facility = catalog.data?.facilityById.get(facilityId);
  const resource = facility?.resources.find((r) => r.id === resourceId);
  const day = startAt ? warsawYmd(startAt) : "";

  // aktualna dostępność wybranego terminu (i alternatywy w tym dniu)
  const avail = useQuery(
    () => getApi().availability({ facilityId, from: warsawDayRange(day).from, to: warsawDayRange(day).to, partySize: people }),
    [facilityId, day, people],
    { enabled: !!facility && !!day && !bookingId },
  );
  // istniejąca rezerwacja z URL (po odświeżeniu / powrocie)
  const existing = useQuery(() => getApi().bookings({ limit: 1000 }).then((r) => r.items.find((b) => b.id === bookingId) ?? null), [bookingId, user?.id], {
    enabled: !!bookingId && !!user,
  });

  const [booking, setBooking] = useState<Booking | null>(null);
  useEffect(() => {
    if (existing.data) setBooking(existing.data);
  }, [existing.data]);

  const step: Step = booking?.status === "CONFIRMED" ? "done" : booking?.status === "HOLD" ? "payment" : "details";
  const slot: Slot | undefined = avail.data?.items.find((s) => s.resourceId === resourceId && s.startAt === startAt);
  const alternatives = (avail.data?.items ?? []).filter((s) => !(s.resourceId === resourceId && s.startAt === startAt)).slice(0, 4);

  if (catalog.loading || status === "loading") return <FlowSkeleton />;
  if (!facility || !resource || !startAt || !endAt)
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <h1 className="font-display text-2xl font-semibold">Nie wiemy, co chcesz zarezerwować</h1>
        <p className="mt-2 text-ink-muted">Link jest niepełny albo obiekt został usunięty.</p>
        <Link href="/" className="mt-4 inline-flex h-11 items-center rounded-full bg-ink px-5 font-semibold text-white">
          Wyszukaj termin
        </Link>
      </div>
    );

  const price = booking?.amountGrosze ?? slot?.priceGrosze ?? (resource.mode === "CAPACITY" ? resource.priceGrossGrosze * people : resource.priceGrossGrosze);
  const photo = facilityPhoto(facility);
  const school = catalog.data!.schoolById.get(facility.schoolId);

  const summary = (
    <div className="overflow-hidden rounded-3xl bg-surface shadow-pop ring-1 ring-line" data-testid="booking-summary">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.src} alt="" className="h-36 w-full object-cover" style={{ objectPosition: photo.position }} />
      <div className="space-y-4 p-5">
        <div>
          <p className="text-sm text-ink-muted">{school?.district.replace(/\s*\(fikc\.\)/, "")}</p>
          <p className="font-display text-xl font-semibold leading-snug">{title(facility)}</p>
          <p className="text-sm text-ink-muted">{resource.name}</p>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[15px]">
          <dt className="text-ink-muted">Kiedy</dt>
          <dd className="font-medium">
            {formatLongDay(startAt)}
            <br />
            {formatRange(startAt, endAt)}
          </dd>
          <dt className="text-ink-muted">Osoby</dt>
          <dd>{plural(booking?.partySize ?? people, "osoba", "osoby", "osób")}</dd>
          <dt className="text-ink-muted">Rodzaj</dt>
          <dd>{resource.mode === "CAPACITY" ? "miejsca w sesji" : "cała przestrzeń na wyłączność"}</dd>
        </dl>
        <div className="flex items-baseline justify-between border-t border-line pt-3">
          <span className="font-medium">Razem</span>
          <span className="font-display text-2xl font-semibold">{price === 0 ? "0 zł" : formatPrice(price)}</span>
        </div>
        {resource.mode === "CAPACITY" && price > 0 && (
          <p className="-mt-3 text-right text-xs text-ink-muted">
            {formatPrice(resource.priceGrossGrosze)} × {booking?.partySize ?? people}
          </p>
        )}
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        {step !== "done" ? (
          <Link href={facilityHref(facility.id, { day, partySize: people })} className="text-sm font-medium text-ink-muted hover:text-ink">
            ← {title(facility)}
          </Link>
        ) : (
          <span />
        )}
        <Progress step={step} />
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          {step === "details" && (
            <DetailsStep
              facility={facility}
              resource={resource}
              user={user}
              slotState={bookingId && existing.loading ? "loading" : avail.loading ? "loading" : avail.error ? "error" : slot ? "free" : "taken"}
              alternatives={alternatives}
              people={people}
              onHeld={(b) => {
                setBooking(b);
                const q = new URLSearchParams(params.toString());
                q.set("rezerwacja", b.id);
                router.replace(`/rezerwacja?${q.toString()}`);
              }}
              onRetryAvail={avail.refetch}
            />
          )}
          {step === "payment" && booking && <PaymentStep booking={booking} skewMs={skewMs} onPaid={setBooking} facility={facility} day={day} people={people} />}
          {step === "done" && booking && <DoneStep booking={booking} facility={facility} resource={resource} />}
        </div>
        <aside className={cn(step === "done" ? "hidden lg:block" : "")}>{summary}</aside>
      </div>
    </div>
  );
}

function FlowSkeleton() {
  return (
    <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[1fr_360px]" role="status" aria-label="Ładowanie rezerwacji">
      <div className="space-y-4">
        <div className="h-8 w-1/2 animate-pulse rounded bg-sunken" />
        <div className="h-40 animate-pulse rounded-2xl bg-sunken" />
      </div>
      <div className="h-80 animate-pulse rounded-3xl bg-sunken" />
    </div>
  );
}

const DEMO_RESIDENTS = [
  { id: "res-001", name: "Anna K.", note: "konto demo mieszkanki" },
  { id: "res-002", name: "Karolina G.", note: "liderka grupy futsalowej" },
];

function DetailsStep({
  facility,
  resource,
  user,
  slotState,
  alternatives,
  people,
  onHeld,
  onRetryAvail,
}: {
  facility: Facility;
  resource: Resource;
  user: User | null;
  slotState: "loading" | "error" | "free" | "taken";
  alternatives: Slot[];
  people: number;
  onHeld: (b: Booking) => void;
  onRetryAvail: () => void;
}) {
  const { login } = usePublicSession();
  const params = useSearchParams();
  const router = useRouter();
  const [asGroup, setAsGroup] = useState(facility.rules.bookingMode === "GROUPS_ONLY");
  const [pending, setPending] = useState(false);
  const [loggingIn, setLoggingIn] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const key = useRef(newRequestId());
  const groupsOnly = facility.rules.bookingMode === "GROUPS_ONLY";

  async function hold() {
    setPending(true);
    setError(null);
    try {
      const res = await getApi().hold(
        { resourceId: resource.id, startAt: params.get("od")!, endAt: params.get("do")!, partySize: people, ...(asGroup && user?.groupId ? { groupId: user.groupId } : {}) },
        key.current,
      );
      onHeld(res.booking);
    } catch (e) {
      key.current = newRequestId();
      setError(e);
      if (isApiError(e) && e.status === 409) onRetryAvail();
    } finally {
      setPending(false);
    }
  }

  async function doLogin(id: string) {
    setLoggingIn(id);
    setError(null);
    try {
      await login(id);
    } catch (e) {
      setError(e);
    } finally {
      setLoggingIn(null);
    }
  }

  const conflict = isApiError(error) && error.status === 409;
  const taken = slotState === "taken" || conflict;

  if (taken)
    return (
      <section aria-labelledby="taken" className="space-y-4">
        <h1 id="taken" className="font-display text-3xl font-semibold tracking-tight">
          Ktoś był szybszy
        </h1>
        <p className="text-[15px] text-ink-muted">Ten termin został właśnie zajęty. Nic nie zostało pobrane. Wybierz inną godzinę w tym samym obiekcie:</p>
        {alternatives.length ? (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="alternatives">
            {alternatives.map((s) => (
              <li key={s.resourceId + s.startAt}>
                <button
                  type="button"
                  onClick={() => router.replace(bookingHref(facility.id, s, people))}
                  className="w-full rounded-xl bg-signal-soft px-3 py-2.5 text-left ring-1 ring-[#b5dc3a]/60 hover:bg-signal"
                >
                  <span className="block font-semibold tabular">{formatTime(s.startAt)}</span>
                  <span className="text-xs text-ink-muted">{facility.resources.find((r) => r.id === s.resourceId)?.name}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px]">W tym dniu nie ma już wolnych godzin.</p>
        )}
        <Link href={facilityHref(facility.id, { partySize: people })} className="inline-block font-medium text-brand hover:underline">
          Zobacz inne dni →
        </Link>
      </section>
    );

  return (
    <section aria-labelledby="details" className="space-y-6">
      <div>
        <h1 id="details" className="font-display text-3xl font-semibold tracking-tight">
          Sprawdź i zarezerwuj
        </h1>
        <p className="mt-1 text-[15px] text-ink-muted">Termin zablokujemy dla Ciebie na 15 minut — w tym czasie dokończysz płatność.</p>
      </div>

      {slotState === "loading" && <Spinner className="size-5" label="Sprawdzamy, czy termin jest nadal wolny…" />}
      {slotState === "error" && (
        <p className="text-sm text-danger">
          Nie udało się sprawdzić terminu.{" "}
          <button type="button" className="font-medium underline" onClick={onRetryAvail}>
            Spróbuj ponownie
          </button>
        </p>
      )}

      <ul className="space-y-3 text-[15px]">
        <li className="flex gap-3">
          <span aria-hidden="true">✓</span>
          <span>
            <strong>Anulowanie w aplikacji</strong> do końca rezerwacji — zwrot jest rejestrowany automatycznie.
          </span>
        </li>
        <li className="flex gap-3">
          <span aria-hidden="true">✓</span>
          <span>
            <strong>Wejście</strong>: {facility.zones.map((z) => z.name.toLowerCase()).join(", ")}. Bilet z przyciskiem „Otwórz wejście” dostaniesz od razu po płatności.
          </span>
        </li>
        {facility.rules.requiresStaff && (
          <li className="flex gap-3">
            <span aria-hidden="true">✓</span>
            <span>Na miejscu dyżuruje ratownik — zajęcia tylko w jego obecności.</span>
          </li>
        )}
      </ul>

      {!user ? (
        <div className="rounded-2xl bg-canvas p-5 ring-1 ring-line" data-testid="inline-login">
          <h2 className="text-lg font-semibold">Zaloguj się, aby zarezerwować</h2>
          <p className="mt-0.5 text-sm text-ink-muted">Twój wybór zostanie zachowany. W wersji demonstracyjnej wybierz konto mieszkańca:</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {DEMO_RESIDENTS.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => doLogin(a.id)}
                  disabled={!!loggingIn}
                  data-testid={`inline-login-${a.id}`}
                  className="flex w-full items-center justify-between rounded-xl bg-surface px-4 py-3 text-left shadow-card ring-1 ring-line hover:ring-ink disabled:opacity-60"
                >
                  <span>
                    <span className="block font-medium">{a.name}</span>
                    <span className="text-sm text-ink-muted">{a.note}</span>
                  </span>
                  {loggingIn === a.id ? <Spinner className="size-4" /> : <span aria-hidden="true">→</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : user.role !== "RESIDENT" ? (
        <p className="rounded-2xl bg-warn-soft p-4 text-[15px]">
          Jesteś zalogowany jako personel ({user.displayName}). Rezerwacje składają konta mieszkańców.{" "}
          <Link href="/logowanie" className="font-medium underline">
            Zmień konto
          </Link>
        </p>
      ) : (
        <>
          {user.groupId && (
            <label className="flex items-start gap-3 rounded-2xl bg-canvas p-4 text-[15px] ring-1 ring-line">
              <input type="checkbox" className="mt-1 size-4 accent-brand" checked={asGroup} disabled={groupsOnly} onChange={(e) => setAsGroup(e.target.checked)} />
              <span>
                Rezerwuję dla mojej grupy
                {groupsOnly && <span className="block text-sm text-ink-muted">Ten obiekt przyjmuje tylko zarejestrowane grupy.</span>}
              </span>
            </label>
          )}
          <p className="text-sm text-ink-muted">Rezerwujesz jako {user.displayName}.</p>
        </>
      )}

      {error && !conflict ? (
        <p role="alert" className="rounded-xl bg-danger-soft p-3 text-[15px] text-danger">
          {userMessage(error)}
        </p>
      ) : null}

      <button
        type="button"
        onClick={hold}
        disabled={!user || user.role !== "RESIDENT" || pending || slotState !== "free"}
        className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-brand text-lg font-semibold text-white hover:bg-brand-hover disabled:bg-brand/40 sm:w-auto sm:px-10"
        data-testid="confirm-hold"
      >
        {pending && <Spinner className="size-5" />}
        {user ? "Zarezerwuj i przejdź do płatności" : "Zaloguj się powyżej, aby kontynuować"}
      </button>
    </section>
  );
}

function PaymentStep({ booking, skewMs, onPaid, facility, day, people }: { booking: Booking; skewMs: number; onPaid: (b: Booking) => void; facility: Facility; day: string; people: number }) {
  const [pending, setPending] = useState<"SUCCESS" | "FAILURE" | null>(null);
  const [declined, setDeclined] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [expired, setExpired] = useState(false);
  const key = useRef(newRequestId());
  const free = booking.amountGrosze === 0;

  async function pay(result: "SUCCESS" | "FAILURE") {
    if (pending) return;
    setPending(result);
    setError(null);
    setDeclined(false);
    try {
      const res = await getApi().pay(booking.id, result, key.current);
      key.current = newRequestId();
      if (res.booking.status === "HOLD") setDeclined(true);
      else onPaid(res.booking);
    } catch (e) {
      if (isApiError(e) && e.status !== 0) key.current = newRequestId(); // błąd sieci: ten sam klucz — bez podwójnej płatności
      if (isApiError(e) && e.status === 410) setExpired(true);
      setError(e);
    } finally {
      setPending(null);
    }
  }

  if (expired)
    return (
      <section className="space-y-4">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Czas na płatność minął</h1>
        <p className="text-[15px] text-ink-muted">Termin wrócił do puli po 15 minutach. Nic nie zostało pobrane.</p>
        <Link href={facilityHref(facility.id, { day, partySize: people })} className="inline-flex h-12 items-center rounded-full bg-ink px-6 font-semibold text-white">
          Wybierz termin ponownie
        </Link>
      </section>
    );

  return (
    <section aria-labelledby="pay" className="space-y-6">
      <div>
        <h1 id="pay" className="font-display text-3xl font-semibold tracking-tight">
          {free ? "Potwierdź rezerwację" : "Płatność"}
        </h1>
        <p className="mt-1 text-[15px] text-ink-muted">{free ? "Ten termin jest bezpłatny." : "Płatność próbna — w wersji demonstracyjnej nie pobieramy pieniędzy."}</p>
      </div>
      {booking.holdExpiresAt && <HoldCountdown expiresAt={booking.holdExpiresAt} skewMs={skewMs} onExpire={() => setExpired(true)} />}

      {declined && (
        <div role="alert" className="rounded-2xl bg-warn-soft p-4 text-[15px]">
          <p className="font-semibold">Płatność odrzucona</p>
          <p>Termin nadal czeka na Ciebie. Spróbuj ponownie przed upływem czasu.</p>
        </div>
      )}
      {error && !expired ? (
        <p role="alert" className="rounded-xl bg-danger-soft p-3 text-[15px] text-danger">
          {userMessage(error)}
        </p>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={() => pay("SUCCESS")}
          disabled={!!pending}
          className="flex h-14 items-center justify-center gap-2 rounded-full bg-brand px-8 text-lg font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
          data-testid="pay-success"
        >
          {pending === "SUCCESS" && <Spinner className="size-5" />}
          {free ? "Potwierdź" : `Zapłać ${formatPrice(booking.amountGrosze)}`}
        </button>
        {!free && (
          <button
            type="button"
            onClick={() => pay("FAILURE")}
            disabled={!!pending}
            className="h-14 rounded-full px-6 text-[15px] font-medium text-ink-muted ring-1 ring-line-strong hover:bg-sunken disabled:opacity-60"
            data-testid="pay-failure"
          >
            {pending === "FAILURE" ? "…" : "Symuluj odrzuconą płatność"}
          </button>
        )}
      </div>
    </section>
  );
}

function DoneStep({ booking, facility, resource }: { booking: Booking; facility: Facility; resource: Resource }) {
  const osm = facility.coordinates
    ? `https://www.openstreetmap.org/?mlat=${facility.coordinates.lat}&mlon=${facility.coordinates.lng}#map=17/${facility.coordinates.lat}/${facility.coordinates.lng}`
    : null;
  const entrance = facility.zones.find((z) => /wej|bram|kołow/i.test(z.name)) ?? facility.zones[0];
  return (
    <section aria-labelledby="done" className="space-y-7" data-testid="booking-done">
      <div className="rounded-3xl bg-night p-6 text-night-ink sm:p-8">
        <p className="flex items-center gap-2 text-sm font-medium text-signal">
          <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-signal text-ink">
            ✓
          </span>
          Rezerwacja potwierdzona
        </p>
        <h1 id="done" className="mt-3 font-display text-3xl font-semibold leading-tight text-white sm:text-4xl">
          {formatLongDay(booking.startAt)}, {formatRange(booking.startAt, booking.endAt)}
        </h1>
        <p className="mt-1 text-lg text-night-ink">
          {title(facility)} · {resource.name}
        </p>
        <p className="text-night-muted">{plural(booking.partySize, "osoba", "osoby", "osób")} · {booking.amountGrosze === 0 ? "bezpłatnie" : `zapłacono ${formatPrice(booking.amountGrosze)}`}</p>
        <Link
          href={`/moje/${encodeURIComponent(booking.id)}`}
          className="mt-6 inline-flex h-12 items-center rounded-full bg-signal px-6 font-semibold text-ink hover:bg-[#bfe63f]"
          data-testid="open-ticket"
        >
          Zobacz bilet
        </Link>
      </div>

      <dl className="grid gap-6 sm:grid-cols-3">
        <div>
          <dt className="text-sm font-semibold">Jak dojechać</dt>
          <dd className="mt-1 text-[15px] text-ink-muted">
            {facility.addressLabel}
            {osm && (
              <>
                <br />
                <a href={osm} target="_blank" rel="noopener noreferrer" className="font-medium text-brand hover:underline">
                  Otwórz na mapie ↗
                </a>
              </>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-sm font-semibold">Którędy wejść</dt>
          <dd className="mt-1 text-[15px] text-ink-muted">
            {entrance?.name}. Od {formatTime(new Date(Date.parse(booking.startAt) - 15 * 60_000).toISOString())} otworzysz je w bilecie.
          </dd>
        </div>
        <div>
          <dt className="text-sm font-semibold">Zmiana planów</dt>
          <dd className="mt-1 text-[15px] text-ink-muted">Anulujesz w bilecie — zwrot jest rejestrowany automatycznie.</dd>
        </div>
      </dl>

      <Link href="/" className="inline-block font-medium text-brand hover:underline">
        Zarezerwuj kolejny termin
      </Link>
    </section>
  );
}

