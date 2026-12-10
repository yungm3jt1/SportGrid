"use client";

import { useMemo, useState } from "react";
import {
  addDaysYmd,
  BLOCK_TYPE_LABEL,
  formatDateTime,
  formatLongDay,
  formatPrice,
  formatRange,
  formatYmd,
  getApi,
  isApiError,
  mondayOf,
  userMessage,
  warsawDayRange,
  warsawMinutes,
  warsawToUtc,
  warsawYmd,
  type BlockType,
  type Booking,
  type Facility,
  type ScheduleBlock,
} from "@/lib/client";
import { useQuery } from "@/lib/client/hooks";
import { useSession } from "../auth/Session";
import { BookingStatusBadge, Badge, FacilityStatusBadge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { SelectField, Segmented, TextField } from "../ui/Field";
import { Sheet } from "../ui/Sheet";
import { ErrorState, Notice, SkeletonList } from "../ui/States";
import { Legend, Timeline, type TimelineItem } from "./Timeline";

type Selected = { kind: "block"; block: ScheduleBlock } | { kind: "booking"; booking: Booking };

/**
 * Harmonogram tygodniowy obiektu: warstwa szkoły (lekcje/zajęcia), okna MOSiR, serwis i rezerwacje.
 * Wiersze = dni tygodnia, oś = godziny. Szczegóły w panelu bocznym; dodanie blokady z obsługą 409.
 */
export function ScheduleBoard({ facilities, allowedTypes }: { facilities: Facility[]; allowedTypes: BlockType[] }) {
  const { serverNow, user } = useSession();
  const today = warsawYmd(new Date(serverNow()));
  const [facilityId, setFacilityId] = useState(facilities[0]?.id ?? "");
  const facility = facilities.find((f) => f.id === facilityId) ?? facilities[0];
  const [resourceId, setResourceId] = useState(facility?.resources[0]?.id ?? "");
  const [week, setWeek] = useState(mondayOf(today));
  const [selected, setSelected] = useState<Selected | null>(null);
  const [adding, setAdding] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  const resource = facility?.resources.find((r) => r.id === resourceId) ?? facility?.resources[0];
  const from = warsawDayRange(week).from;
  const to = warsawDayRange(addDaysYmd(week, 7)).from;
  const q = useQuery(() => getApi().schedule({ facilityId: facility!.id, from, to }), [facility?.id, from, to], { enabled: !!facility });

  const days = Array.from({ length: 7 }, (_, i) => addDaysYmd(week, i));
  const items = useMemo<TimelineItem[]>(() => {
    if (!q.data || !resource) return [];
    const out: TimelineItem[] = [];
    const startEnd = (s: string, e: string) => {
      const sd = warsawYmd(s);
      const ed = warsawYmd(e);
      return { rowId: sd, startMin: warsawMinutes(s), endMin: ed === sd ? warsawMinutes(e) : 24 * 60 };
    };
    for (const b of q.data.blocks.filter((x) => x.resourceId === resource.id)) {
      const pos = startEnd(b.startAt, b.endAt);
      if (b.type === "OPERATOR") {
        out.push({ id: b.id, ...pos, tone: "mosir", band: true, title: `${BLOCK_TYPE_LABEL.OPERATOR}: ${formatRange(b.startAt, b.endAt)}` });
      } else {
        out.push({
          id: b.id,
          ...pos,
          tone: b.type === "SCHOOL" ? "school" : "maintenance",
          label: b.reason,
          title: `${BLOCK_TYPE_LABEL[b.type]}: ${b.reason}, ${formatYmd(pos.rowId)} ${formatRange(b.startAt, b.endAt)}`,
          onClick: () => setSelected({ kind: "block", block: b }),
          testId: "schedule-block",
        });
      }
    }
    for (const b of q.data.bookings.filter((x) => x.resourceId === resource.id)) {
      const pos = startEnd(b.startAt, b.endAt);
      out.push({
        id: b.id,
        ...pos,
        tone: b.status === "HOLD" ? "hold" : "booking",
        label: `${b.partySize} os.`,
        title: `Rezerwacja (${b.status === "HOLD" ? "blokada w trakcie płatności" : "potwierdzona"}): ${formatYmd(pos.rowId)} ${formatRange(b.startAt, b.endAt)}, ${b.partySize} os.`,
        onClick: () => setSelected({ kind: "booking", booking: b }),
        testId: "schedule-booking",
      });
    }
    return out;
  }, [q.data, resource]);

  if (!facility) return <Notice tone="info">Brak obiektów przypisanych do tego konta.</Notice>;

  const rows = days.map((d) => ({ id: d, label: d === today ? `${formatYmd(d)} · dziś` : formatYmd(d) }));
  const bookingsCount = q.data?.bookings.filter((b) => b.resourceId === resource?.id).length ?? 0;
  const schoolCount = q.data?.blocks.filter((b) => b.resourceId === resource?.id && b.type === "SCHOOL").length ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        {facilities.length > 1 && (
          <div className="w-full max-w-xs">
            <SelectField
              label="Obiekt"
              value={facility.id}
              onChange={(e) => {
                const f = facilities.find((x) => x.id === e.target.value)!;
                setFacilityId(f.id);
                setResourceId(f.resources[0]?.id ?? "");
              }}
              options={facilities.map((f) => ({ value: f.id, label: f.name }))}
            />
          </div>
        )}
        {facility.resources.length > 1 && (
          <Segmented label="Zasób" value={resource!.id} onChange={setResourceId} options={facility.resources.map((r) => ({ value: r.id, label: r.name }))} />
        )}
        <div>
          <p className="mb-1.5 text-sm font-medium">Tydzień</p>
          <div className="flex items-center gap-1">
            <Button variant="secondary" size="md" onClick={() => setWeek(addDaysYmd(week, -7))} aria-label="Poprzedni tydzień">
              ←
            </Button>
            <span className="min-w-40 px-2 text-center text-sm tabular">
              {formatYmd(week)} – {formatYmd(addDaysYmd(week, 6))}
            </span>
            <Button variant="secondary" size="md" onClick={() => setWeek(addDaysYmd(week, 7))} aria-label="Następny tydzień">
              →
            </Button>
            {week !== mondayOf(today) && (
              <Button variant="ghost" size="md" onClick={() => setWeek(mondayOf(today))}>
                Dziś
              </Button>
            )}
          </div>
        </div>
        <div className="ml-auto">
          <Button onClick={() => setAdding(true)} data-testid="add-block">
            Dodaj blokadę
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
        <FacilityStatusBadge status={facility.status} />
        {facility.statusReason && <span>{facility.statusReason}</span>}
        <span>
          · {resource?.name}: {schoolCount} bloków szkoły, {bookingsCount} rezerwacji w tym tygodniu
        </span>
      </div>

      {flash && (
        <Notice tone="ok" title="Zapisano">
          {flash}
        </Notice>
      )}

      {q.loading ? (
        <SkeletonList rows={4} label="Ładowanie harmonogramu…" />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.refetch} />
      ) : (
        <>
          <Timeline rows={rows} items={items} ariaLabel={`Harmonogram tygodnia: ${facility.name}, ${resource?.name}`} emptyRowText="Brak okna MOSiR" />
          <Legend
            items={[
              { tone: "mosir", label: "Okno MOSiR (dostępne dla mieszkańców)" },
              { tone: "school", label: "Zajęcia szkoły — pierwszeństwo" },
              { tone: "maintenance", label: "Serwis" },
              { tone: "booking", label: "Rezerwacja potwierdzona" },
              { tone: "hold", label: "Blokada w trakcie płatności" },
            ]}
          />
          {user.role === "SCHOOL" && <p className="text-xs text-ink-muted">Dane rezerwujących są ukryte — szkoła widzi tylko zajętość i liczbę osób.</p>}
        </>
      )}

      <Sheet open={!!selected} onClose={() => setSelected(null)} side="right" title={selected?.kind === "booking" ? "Rezerwacja" : "Blok harmonogramu"}>
        {selected?.kind === "block" && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[15px]">
            <dt className="text-ink-muted">Rodzaj</dt>
            <dd>
              <Badge tone={selected.block.type === "SCHOOL" ? "info" : "warn"}>{BLOCK_TYPE_LABEL[selected.block.type]}</Badge>
            </dd>
            <dt className="text-ink-muted">Opis</dt>
            <dd>{selected.block.reason}</dd>
            <dt className="text-ink-muted">Termin</dt>
            <dd className="tabular">
              {formatLongDay(selected.block.startAt)}, {formatRange(selected.block.startAt, selected.block.endAt)}
            </dd>
            <dt className="text-ink-muted">Zasób</dt>
            <dd>{facility.resources.find((r) => r.id === selected.block.resourceId)?.name}</dd>
          </dl>
        )}
        {selected?.kind === "booking" && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[15px]">
            <dt className="text-ink-muted">Status</dt>
            <dd>
              <BookingStatusBadge status={selected.booking.status} />
            </dd>
            <dt className="text-ink-muted">Termin</dt>
            <dd className="tabular">
              {formatLongDay(selected.booking.startAt)}, {formatRange(selected.booking.startAt, selected.booking.endAt)}
            </dd>
            <dt className="text-ink-muted">Osoby</dt>
            <dd>{selected.booking.partySize}</dd>
            <dt className="text-ink-muted">Rezerwujący</dt>
            <dd>{selected.booking.userId === "anonymized" ? "Ukryty (dane osobowe)" : `${selected.booking.userId} (konto demo)`}</dd>
            {selected.booking.groupId && (
              <>
                <dt className="text-ink-muted">Grupa</dt>
                <dd>{selected.booking.groupId}</dd>
              </>
            )}
            {user.role === "OPERATOR" && (
              <>
                <dt className="text-ink-muted">Kwota</dt>
                <dd>{formatPrice(selected.booking.amountGrosze)}</dd>
                <dt className="text-ink-muted">Utworzona</dt>
                <dd>{formatDateTime(selected.booking.createdAt)}</dd>
              </>
            )}
          </dl>
        )}
      </Sheet>

      <Sheet open={adding} onClose={() => setAdding(false)} title="Dodaj blokadę" description={`${facility.name}. Blokada ma pierwszeństwo przed rezerwacjami mieszkańców.`}>
        {adding && (
          <AddBlockForm
            facility={facility}
            defaultResourceId={resource!.id}
            defaultDay={days.includes(today) ? today : week}
            allowedTypes={allowedTypes}
            knownBookings={q.data?.bookings ?? []}
            onDone={(msg, day) => {
              setAdding(false);
              setFlash(msg);
              setWeek(mondayOf(day));
              void q.refetch();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function AddBlockForm({
  facility,
  defaultResourceId,
  defaultDay,
  allowedTypes,
  knownBookings,
  onDone,
}: {
  facility: Facility;
  defaultResourceId: string;
  defaultDay: string;
  allowedTypes: BlockType[];
  knownBookings: Booking[];
  onDone: (message: string, day: string) => void;
}) {
  const [resourceId, setResourceId] = useState(defaultResourceId);
  const [day, setDay] = useState(defaultDay);
  const [start, setStart] = useState("17:00");
  const [end, setEnd] = useState("19:00");
  const [type, setType] = useState<BlockType>(allowedTypes[0]);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [touched, setTouched] = useState(false);

  const invalidTime = start >= end;
  const reasonError = touched && !reason.trim() ? "Podaj krótki powód — zobaczą go operator i mieszkańcy, których dotyczy zmiana." : undefined;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (invalidTime || !reason.trim()) return;
    setPending(true);
    setError(null);
    try {
      const [sh, sm] = start.split(":").map(Number);
      const [eh, em] = end.split(":").map(Number);
      await getApi().createBlock({ resourceId, type, reason: reason.trim(), startAt: warsawToUtc(day, sh, sm), endAt: warsawToUtc(day, eh, em) });
      onDone(`${BLOCK_TYPE_LABEL[type]}: ${formatYmd(day)} ${start}–${end} — ${reason.trim()}`, day);
    } catch (err) {
      setError(err);
      setPending(false);
    }
  }

  const conflict = isApiError(error) && error.code === "SCHEDULE_CONFLICT";
  const conflicting = conflict ? error.conflictingBookingIds : [];

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {facility.resources.length > 1 && (
        <SelectField label="Zasób" value={resourceId} onChange={(e) => setResourceId(e.target.value)} options={facility.resources.map((r) => ({ value: r.id, label: r.name }))} />
      )}
      <SelectField
        label="Rodzaj"
        value={type}
        onChange={(e) => setType(e.target.value as BlockType)}
        options={allowedTypes.map((t) => ({ value: t, label: BLOCK_TYPE_LABEL[t] }))}
      />
      <TextField label="Dzień" type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Od" type="time" step={900} value={start} onChange={(e) => setStart(e.target.value)} required />
        <TextField label="Do" type="time" step={900} value={end} onChange={(e) => setEnd(e.target.value)} required error={invalidTime ? "Koniec musi być po początku." : undefined} />
      </div>
      <TextField label="Powód" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="np. Zawody szkolne, przegląd techniczny" error={reasonError} required />

      {conflict && (
        <Notice tone="warn" title="Konflikt z rezerwacjami">
          <p>{error.message || "Blokada koliduje z potwierdzonymi rezerwacjami."}</p>
          {conflicting.length > 0 && (
            <ul className="mt-2 list-disc space-y-0.5 pl-5">
              {conflicting.map((id) => {
                const b = knownBookings.find((x) => x.id === id);
                return <li key={id}>{b ? `${formatYmd(warsawYmd(b.startAt))}, ${formatRange(b.startAt, b.endAt)} — ${b.partySize} os.` : id}</li>;
              })}
            </ul>
          )}
          <p className="mt-2">Nic nie zostało zmienione. Wybierz inny przedział albo uzgodnij z operatorem MOSiR przeniesienie lub anulowanie tych rezerwacji (osobny proces z powiadomieniem mieszkańców).</p>
        </Notice>
      )}
      {error && !conflict ? (
        <Notice tone="danger" title="Nie udało się zapisać">
          {userMessage(error)}
        </Notice>
      ) : null}

      <div className="flex justify-end gap-2">
        <Button type="submit" loading={pending} data-testid="submit-block">
          Zapisz blokadę
        </Button>
      </div>
    </form>
  );
}
