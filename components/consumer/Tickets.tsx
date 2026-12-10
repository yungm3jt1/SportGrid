"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  formatDateTime,
  formatLongDay,
  formatPrice,
  formatRange,
  formatTime,
  getApi,
  plural,
  userMessage,
  type Booking,
  type Facility,
  type Ticket,
} from "@/lib/client";
import { useCatalog, type Catalog } from "@/lib/client/catalog";
import { useQuery } from "@/lib/client/hooks";
import { usePublicSession } from "../auth/PublicSession";
import { UnlockPanel } from "../booking/UnlockPanel";
import { facilityPhoto } from "../discover/photos";
import { Spinner } from "../ui/Spinner";
import { cn } from "../ui/cn";
import { facilityHref } from "./booking-link";

const title = (f: Facility) => f.name.replace(/\s*\(demo\)$/, "");
const DEMO_RESIDENTS = [
  { id: "res-001", name: "Anna K." },
  { id: "res-002", name: "Karolina G." },
];

/** Logowanie w miejscu (sesja opcjonalna) — wspólne dla „Moje” i biletu. */
function LoginPrompt({ why }: { why: string }) {
  const { login } = usePublicSession();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  return (
    <div className="mx-auto max-w-md py-10 text-center">
      <h1 className="font-display text-2xl font-semibold">{why}</h1>
      <p className="mt-1 text-ink-muted">Wersja demonstracyjna — wybierz konto mieszkańca.</p>
      <div className="mt-5 grid gap-2">
        {DEMO_RESIDENTS.map((a) => (
          <button
            key={a.id}
            type="button"
            disabled={!!pending}
            onClick={async () => {
              setPending(a.id);
              setError(null);
              try {
                await login(a.id);
              } catch (e) {
                setError(e);
              } finally {
                setPending(null);
              }
            }}
            className="flex h-12 items-center justify-between rounded-xl bg-surface px-4 font-medium shadow-card ring-1 ring-line hover:ring-ink"
          >
            {a.name} {pending === a.id ? <Spinner className="size-4" /> : <span aria-hidden="true">→</span>}
          </button>
        ))}
      </div>
      {error ? <p className="mt-3 text-sm text-danger">{userMessage(error)}</p> : null}
    </div>
  );
}

function ctx(catalog: Catalog | undefined, b: Booking) {
  const c = catalog?.resourceById.get(b.resourceId);
  return { facility: c?.facility, resource: c?.resource, school: c ? catalog!.schoolById.get(c.facility.schoolId) : undefined };
}

/* ---------------- Moje rezerwacje ---------------- */

export function MyBookings() {
  const { user, status, serverNow } = usePublicSession();
  const catalog = useCatalog();
  const q = useQuery(() => getApi().bookings({ limit: 1000 }), [user?.id], { enabled: user?.role === "RESIDENT" });

  if (status === "loading") return <div className="h-64 animate-pulse rounded-3xl bg-sunken" role="status" aria-label="Ładowanie" />;
  if (!user) return <LoginPrompt why="Zaloguj się, aby zobaczyć swoje rezerwacje" />;
  if (user.role !== "RESIDENT") return <p className="py-10 text-center">To konto personelu — rezerwacje mają konta mieszkańców.</p>;
  if (q.loading || catalog.loading) return <div className="h-64 animate-pulse rounded-3xl bg-sunken" role="status" aria-label="Ładowanie rezerwacji" />;
  if (q.error)
    return (
      <p className="py-10 text-center text-danger">
        {userMessage(q.error)}{" "}
        <button type="button" className="underline" onClick={q.refetch}>
          Spróbuj ponownie
        </button>
      </p>
    );

  const now = serverNow();
  const items = q.data!.items;
  const upcoming = items.filter((b) => (b.status === "CONFIRMED" || b.status === "HOLD") && Date.parse(b.endAt) > now).sort((a, b) => a.startAt.localeCompare(b.startAt));
  const past = items.filter((b) => !upcoming.includes(b)).sort((a, b) => b.startAt.localeCompare(a.startAt));
  const [first, ...rest] = upcoming;

  return (
    <div className="mx-auto max-w-3xl space-y-10">
      <h1 className="font-display text-3xl font-semibold tracking-tight">Moje rezerwacje</h1>

      {first ? (
        <NextCard b={first} catalog={catalog.data!} now={now} />
      ) : (
        <div className="rounded-3xl bg-surface p-8 text-center shadow-card ring-1 ring-line">
          <p className="font-display text-xl font-semibold">Nie masz zaplanowanych zajęć</p>
          <p className="mt-1 text-ink-muted">Znajdź wolny termin — rezerwacja zajmuje mniej niż minutę.</p>
          <Link href="/" className="mt-4 inline-flex h-11 items-center rounded-full bg-ink px-5 font-semibold text-white">
            Szukaj terminu
          </Link>
        </div>
      )}

      {rest.length > 0 && (
        <section aria-labelledby="upc">
          <h2 id="upc" className="mb-2 text-lg font-semibold">
            Później
          </h2>
          <ul className="divide-y divide-line">
            {rest.map((b) => (
              <BookingLine key={b.id} b={b} catalog={catalog.data!} />
            ))}
          </ul>
        </section>
      )}
      {past.length > 0 && (
        <section aria-labelledby="hist">
          <h2 id="hist" className="mb-2 text-lg font-semibold">
            Historia
          </h2>
          <ul className="divide-y divide-line">
            {past.slice(0, 20).map((b) => (
              <BookingLine key={b.id} b={b} catalog={catalog.data!} muted />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function NextCard({ b, catalog, now }: { b: Booking; catalog: Catalog; now: number }) {
  const { facility, resource } = ctx(catalog, b);
  if (!facility) return null;
  const active = Date.parse(b.startAt) - 15 * 60_000 <= now;
  const photo = facilityPhoto(facility);
  return (
    <Link
      href={`/moje/${encodeURIComponent(b.id)}`}
      className="group grid overflow-hidden rounded-3xl bg-night text-night-ink shadow-pop sm:grid-cols-[1fr_220px]"
      data-testid="booking-row"
    >
      <div className="p-6">
        <p className={cn("text-sm font-medium", active ? "text-signal" : "text-night-muted")}>{b.status === "HOLD" ? "Czeka na płatność" : active ? "Trwa teraz — możesz wejść" : "Najbliższe zajęcia"}</p>
        <p className="mt-2 font-display text-3xl font-semibold leading-tight text-white">{formatRange(b.startAt, b.endAt)}</p>
        <p className="text-night-ink">{formatLongDay(b.startAt)}</p>
        <p className="mt-3 text-white">{title(facility)}</p>
        <p className="text-sm text-night-muted">
          {resource?.name} · {plural(b.partySize, "osoba", "osoby", "osób")}
        </p>
        <span className="mt-5 inline-flex h-11 items-center rounded-full bg-signal px-5 font-semibold text-ink group-hover:bg-[#bfe63f]">
          {b.status === "HOLD" ? "Dokończ płatność" : active ? "Otwórz wejście" : "Bilet i dojazd"} →
        </span>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.src} alt="" className="hidden h-full w-full object-cover sm:block" style={{ objectPosition: photo.position }} />
    </Link>
  );
}

function BookingLine({ b, catalog, muted }: { b: Booking; catalog: Catalog; muted?: boolean }) {
  const { facility } = ctx(catalog, b);
  const status: Record<string, string> = { CONFIRMED: "Potwierdzona", HOLD: "Czeka na płatność", CANCELLED: "Anulowana", EXPIRED: "Wygasła", COMPLETED: "Zakończona" };
  return (
    <li>
      <Link href={`/moje/${encodeURIComponent(b.id)}`} className="flex items-center justify-between gap-4 py-3 hover:bg-canvas" data-testid="booking-row">
        <div className="min-w-0">
          <p className={cn("font-medium", muted && "text-ink-muted")}>
            {formatLongDay(b.startAt)}, {formatRange(b.startAt, b.endAt)}
          </p>
          <p className="truncate text-sm text-ink-muted">
            {facility ? title(facility) : b.resourceId}
            {b.cancelReason && ` · ${b.cancelReason}`}
          </p>
        </div>
        <span className={cn("shrink-0 text-sm", b.status === "CONFIRMED" ? "font-medium text-brand" : "text-ink-muted")}>{status[b.status]}</span>
      </Link>
    </li>
  );
}

/* ---------------- Bilet / wejście ---------------- */

interface QrApi {
  (typeNumber: number, level: "L" | "M" | "Q" | "H"): { addData(s: string): void; make(): void; createSvgTag(o: { cellSize?: number; margin?: number; scalable?: boolean }): string };
}
declare global {
  interface Window {
    qrcode?: QrApi;
  }
}

/** QR generowany lokalnie (qrcode-generator, MIT) — zawiera wyłącznie kod biletu (ten sam co tekstowy). */
function QrCode({ value }: { value: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const render = () => {
      const qr = window.qrcode!(0, "M");
      qr.addData(value);
      qr.make();
      if (!cancelled) setSvg(qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }));
    };
    if (window.qrcode) return render();
    const s = document.createElement("script");
    s.src = "/vendor/qrcode/qrcode.js";
    s.onload = render;
    document.head.appendChild(s);
    return () => {
      cancelled = true;
    };
  }, [value]);
  return svg ? (
    <div className="size-36 [&>svg]:size-full" role="img" aria-label={`Kod QR biletu ${value}`} dangerouslySetInnerHTML={{ __html: svg }} data-testid="ticket-qr" />
  ) : (
    <div className="size-36 animate-pulse rounded bg-sunken" aria-hidden="true" />
  );
}

export function TicketView({ id }: { id: string }) {
  const { user, status, serverNow } = usePublicSession();
  const catalog = useCatalog();
  const bq = useQuery(() => getApi().bookings({ limit: 1000 }).then((r) => r.items.find((b) => b.id === id) ?? null), [id, user?.id], { enabled: user?.role === "RESIDENT" });
  const [booking, setBooking] = useState<Booking | null>(null);
  useEffect(() => setBooking(bq.data ?? null), [bq.data]);
  const confirmed = booking?.status === "CONFIRMED";
  const tq = useQuery(() => getApi().ticket(id), [id, confirmed], { enabled: !!confirmed });
  const now = serverNow();
  const t: Ticket | undefined = tq.data;
  const active = t ? now >= Date.parse(t.validFrom) && now < Date.parse(t.validUntil) : false;
  const { facility } = booking ? ctx(catalog.data, booking) : { facility: undefined };
  const devices = useQuery(() => getApi().devices({ facilityId: facility!.id }), [facility?.id, active], { enabled: active && !!facility, pollMs: active ? 10_000 : undefined });

  if (status === "loading") return <div className="mx-auto h-[540px] max-w-md animate-pulse rounded-3xl bg-sunken" role="status" aria-label="Ładowanie biletu" />;
  if (!user) return <LoginPrompt why="Zaloguj się, aby zobaczyć bilet" />;
  if (bq.loading || catalog.loading) return <div className="mx-auto h-[540px] max-w-md animate-pulse rounded-3xl bg-sunken" role="status" aria-label="Ładowanie biletu" />;
  if (!booking || !facility)
    return (
      <div className="py-16 text-center">
        <h1 className="font-display text-2xl font-semibold">Nie znaleźliśmy tej rezerwacji</h1>
        <Link href="/moje" className="mt-3 inline-block font-medium text-brand underline">
          Moje rezerwacje
        </Link>
      </div>
    );

  const { resource, school } = ctx(catalog.data, booking);
  const entrance = facility.zones.find((z) => t?.authorizedZoneIds.includes(z.id) && /wej|bram|kołow/i.test(z.name)) ?? facility.zones.find((z) => t?.authorizedZoneIds.includes(z.id));
  const unlockable = (devices.data?.items ?? []).filter((d) => d.capabilities.includes("UNLOCK") && t?.authorizedZoneIds.includes(d.zoneId));
  const zoneName = (zid: string) => facility.zones.find((z) => z.id === zid)?.name ?? zid;
  const before = t ? now < Date.parse(t.validFrom) : false;
  const after = booking.status === "COMPLETED" || (t ? now >= Date.parse(t.validUntil) : Date.parse(booking.endAt) <= now);
  const osm = facility.coordinates ? `https://www.openstreetmap.org/?mlat=${facility.coordinates.lat}&mlon=${facility.coordinates.lng}#map=17/${facility.coordinates.lat}/${facility.coordinates.lng}` : null;

  if (booking.status === "HOLD")
    return (
      <div className="mx-auto max-w-md py-10 text-center">
        <h1 className="font-display text-2xl font-semibold">Ta rezerwacja czeka na płatność</h1>
        <Link
          href={`/rezerwacja?${new URLSearchParams({ obiekt: facility.id, zasob: booking.resourceId, od: booking.startAt, do: booking.endAt, osoby: String(booking.partySize), rezerwacja: booking.id }).toString()}`}
          className="mt-4 inline-flex h-12 items-center rounded-full bg-brand px-6 font-semibold text-white"
        >
          Dokończ płatność
        </Link>
      </div>
    );

  return (
    <div className="mx-auto max-w-md space-y-5">
      <Link href="/moje" className="text-sm font-medium text-ink-muted hover:text-ink">
        ← Moje rezerwacje
      </Link>

      {/* karta pokładowa */}
      <article className="overflow-hidden rounded-[28px] bg-surface shadow-pop ring-1 ring-line" data-testid="ticket">
        <div className={cn("px-6 pb-6 pt-5", booking.status === "CONFIRMED" ? "bg-night text-night-ink" : "bg-sunken text-ink")}>
          <div className="flex items-center justify-between text-xs uppercase tracking-[0.12em]">
            <span className={booking.status === "CONFIRMED" ? "text-night-muted" : "text-ink-muted"}>Bilet wstępu</span>
            <span className={cn("rounded-full px-2 py-0.5 font-semibold", active ? "bg-signal text-ink" : booking.status === "CONFIRMED" ? "bg-night-2 text-night-ink" : "bg-surface text-ink-muted")}>
              {booking.status === "CANCELLED" ? "Anulowany" : booking.status === "EXPIRED" ? "Wygasły" : active ? "Aktywny teraz" : after ? "Wykorzystany" : "Ważny"}
            </span>
          </div>
          <h1 className={cn("mt-4 font-display text-[40px] font-semibold leading-none tabular", booking.status === "CONFIRMED" && "text-white")}>{formatRange(booking.startAt, booking.endAt)}</h1>
          <p className="mt-1.5">{formatLongDay(booking.startAt)}</p>
          <p className={cn("mt-4 text-lg font-medium", booking.status === "CONFIRMED" && "text-white")}>{title(facility)}</p>
          <p className={booking.status === "CONFIRMED" ? "text-night-muted" : "text-ink-muted"}>
            {resource?.name} · {plural(booking.partySize, "osoba", "osoby", "osób")}
          </p>
        </div>

        <div aria-hidden="true" className="relative h-6 bg-surface">
          <span className="absolute -left-3 top-1/2 size-6 -translate-y-1/2 rounded-full bg-canvas" />
          <span className="absolute -right-3 top-1/2 size-6 -translate-y-1/2 rounded-full bg-canvas" />
          <span className="absolute inset-x-6 top-1/2 border-t-2 border-dashed border-line" />
        </div>

        <div className="space-y-5 px-6 pb-6">
          {booking.status === "CONFIRMED" ? (
            tq.loading ? (
              <Spinner className="size-5" label="Ładowanie kodu…" />
            ) : tq.error ? (
              <p className="text-sm text-danger">{userMessage(tq.error)}</p>
            ) : (
              t && (
                <>
                  <dl className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <dt className="text-ink-muted">Wejście</dt>
                      <dd className="font-semibold">{entrance?.name ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-ink-muted">Ważny</dt>
                      <dd className="font-semibold tabular">
                        {formatTime(t.validFrom)}–{formatTime(t.validUntil)}
                      </dd>
                    </div>
                  </dl>

                  {/* stan wejścia zależny od czasu */}
                  {active ? (
                    <section aria-labelledby="access" className="space-y-3">
                      <h2 id="access" className="sr-only">
                        Wejście
                      </h2>
                      {devices.loading ? (
                        <Spinner className="size-5" label="Łączenie z obiektem…" />
                      ) : devices.error ? (
                        <p className="text-sm text-danger">Nie udało się połączyć z obiektem. Pokaż kod obsłudze.</p>
                      ) : unlockable.length === 0 ? (
                        <p className="rounded-xl bg-warn-soft p-3 text-sm">To wejście nie ma zamka obsługiwanego z aplikacji — pokaż kod obsłudze.</p>
                      ) : (
                        unlockable.map((d) =>
                          d.online ? (
                            <UnlockPanel key={d.id} bookingId={booking.id} deviceId={d.id} label={zoneName(d.zoneId)} />
                          ) : (
                            <div key={d.id} className="rounded-xl bg-warn-soft p-3 text-sm" role="status">
                              <p className="font-semibold">{zoneName(d.zoneId)}: zamek nie ma teraz łączności</p>
                              <p>Nie wysyłamy polecenia, które by nie dotarło. Pokaż kod obsłudze albo zadzwoń do dyspozytora MOSiR.</p>
                            </div>
                          ),
                        )
                      )}
                    </section>
                  ) : before ? (
                    <section className="rounded-2xl bg-canvas p-4 text-sm" aria-label="Przed wejściem">
                      <p className="font-semibold">Wejście otworzysz od {formatDateTime(t.validFrom)}</p>
                      <p className="mt-1 text-ink-muted">
                        {facility.addressLabel}
                        {osm && (
                          <>
                            {" · "}
                            <a href={osm} target="_blank" rel="noopener noreferrer" className="font-medium text-brand hover:underline">
                              jak dojechać ↗
                            </a>
                          </>
                        )}
                      </p>
                    </section>
                  ) : (
                    <section className="rounded-2xl bg-canvas p-4 text-sm">
                      <p className="font-semibold">Zajęcia zakończone</p>
                      <Link href={facilityHref(facility.id, { partySize: booking.partySize })} className="mt-1 inline-block font-medium text-brand hover:underline">
                        Zarezerwuj ponownie →
                      </Link>
                    </section>
                  )}

                  <div className="flex items-center gap-5 border-t border-line pt-5">
                    <QrCode value={t.code} />
                    <div className="min-w-0">
                      <p className="text-xs uppercase tracking-wider text-ink-muted">Kod dla obsługi</p>
                      <p className="mt-1 break-all font-mono text-2xl font-semibold tracking-[0.12em]" data-testid="ticket-code">
                        {t.code}
                      </p>
                      <p className="mt-1.5 text-xs text-ink-muted">Pokaż, gdy zamek nie odpowiada. Bramki w pilotażu nie skanują QR — kod czyta obsługa.</p>
                    </div>
                  </div>
                </>
              )
            )
          ) : (
            <p className="text-[15px] text-ink-muted">{booking.cancelReason ?? "Ta rezerwacja nie jest aktywna."}</p>
          )}
        </div>
      </article>

      <p className="px-2 text-xs text-ink-muted">Otwarcie w aplikacji nie potwierdza obecności. Wyjście ewakuacyjne działa niezależnie od aplikacji.</p>

      {booking.status === "CONFIRMED" && !after && <CancelBox booking={booking} onChange={setBooking} school={school?.name} />}
      {booking.status !== "CONFIRMED" && (
        <Link href={facilityHref(facility.id, { partySize: booking.partySize })} className="inline-flex h-11 items-center rounded-full bg-ink px-5 font-semibold text-white">
          Zarezerwuj inny termin
        </Link>
      )}
    </div>
  );
}

function CancelBox({ booking, onChange }: { booking: Booking; onChange: (b: Booking) => void; school?: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (!confirming)
    return (
      <button type="button" onClick={() => setConfirming(true)} className="w-full rounded-2xl px-4 py-3 text-[15px] font-medium text-danger ring-1 ring-line hover:bg-danger-soft">
        Anuluj rezerwację
      </button>
    );
  return (
    <div className="space-y-3 rounded-2xl bg-surface p-4 ring-1 ring-line">
      <p className="text-[15px]">
        Anulować?{booking.amountGrosze > 0 ? ` Zwrot ${formatPrice(booking.amountGrosze)} zostanie zarejestrowany.` : ""} Bilet przestanie działać, a termin wróci do puli.
      </p>
      {error ? <p className="text-sm text-danger">{userMessage(error)}</p> : null}
      <div className="flex gap-2">
        <button
          type="button"
          data-testid="confirm-cancel"
          disabled={pending}
          onClick={async () => {
            setPending(true);
            setError(null);
            try {
              onChange((await getApi().cancel(booking.id, "Anulowane przez mieszkańca")).booking);
            } catch (e) {
              setError(e);
              setPending(false);
            }
          }}
          className="h-11 rounded-full bg-danger px-5 font-semibold text-white disabled:opacity-60"
        >
          {pending ? "Anuluję…" : "Tak, anuluj"}
        </button>
        <button type="button" onClick={() => setConfirming(false)} disabled={pending} className="h-11 rounded-full px-5 font-medium ring-1 ring-line-strong">
          Nie
        </button>
      </div>
    </div>
  );
}
