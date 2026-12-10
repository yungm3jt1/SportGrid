"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useSession } from "@/components/auth/Session";
import { BookingSheetBody, type SlotChoice } from "@/components/resident/BookingSheet";
import { DayPicker, PartySizeStepper } from "@/components/resident/DayPicker";
import { accessibilityLabels, FacilitySlots } from "@/components/resident/FacilitySlots";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Sheet } from "@/components/ui/Sheet";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/States";
import { formatDuration, formatPrice, SPORT_LABEL, warsawDayRange, warsawYmd } from "@/lib/client";
import { useCatalog } from "@/lib/client/catalog";

export default function FacilityPage() {
  const { id } = useParams<{ id: string }>();
  const { user, serverNow } = useSession();
  const today = useMemo(() => warsawYmd(new Date(serverNow())), [serverNow]);
  const [day, setDay] = useState(today);
  const [partySize, setPartySize] = useState(2);
  const [choice, setChoice] = useState<SlotChoice | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const catalog = useCatalog();

  if (catalog.loading) return <SkeletonList rows={3} />;
  if (catalog.error) return <ErrorState error={catalog.error} onRetry={catalog.refetch} />;
  const facility = catalog.data!.facilityById.get(id);
  if (!facility)
    return (
      <EmptyState
        title="Nie znaleziono obiektu"
        action={
          <Link href="/app" className="font-medium text-brand underline">
            Wróć do wyszukiwania
          </Link>
        }
      />
    );
  const school = catalog.data!.schoolById.get(facility.schoolId);
  const range = warsawDayRange(day);
  const a11y = accessibilityLabels(facility);

  return (
    <div className="space-y-4">
      <Link href="/app" className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">
        ← Wszystkie obiekty
      </Link>
      <h1 className="sr-only">{facility.name}</h1>

      <section aria-label="Filtry" className="space-y-4 rounded-lg border border-line bg-surface p-4 shadow-card">
        <DayPicker today={today} value={day} onChange={setDay} />
        <PartySizeStepper value={partySize} onChange={setPartySize} />
      </section>

      <FacilitySlots
        facility={facility}
        school={school}
        user={user}
        from={range.from}
        to={range.to}
        partySize={partySize}
        reloadKey={reloadKey}
        onPick={setChoice}
        showDetailsLink={false}
      />

      <Card>
        <CardHeader title="Zasady i udogodnienia" description={school ? `Gospodarz: ${school.name}` : undefined} />
        <CardBody className="space-y-4 text-[15px]">
          {school && (
            <div>
              <h3 className="text-sm font-semibold">Godziny dla mieszkańców (okno MOSiR)</h3>
              <p className="text-ink-muted">
                Dni robocze {school.rules.weekdayFrom}–{school.rules.weekdayTo}
                {school.rules.weekendFrom ? `, weekendy ${school.rules.weekendFrom}–${school.rules.weekendTo}` : ", weekendy zamknięte"}. Rezerwacja min.{" "}
                {school.rules.minNoticeHours} h wcześniej.
              </p>
              {school.rules.notes && <p className="mt-1 text-ink-muted">{school.rules.notes}</p>}
            </div>
          )}
          <div>
            <h3 className="text-sm font-semibold">Co można zarezerwować</h3>
            <ul className="mt-1 space-y-1">
              {facility.resources.map((r) => (
                <li key={r.id} className="text-ink-muted">
                  <span className="text-ink">{r.name}</span> — {formatDuration(r.durationMinutes)}, do {r.capacity} os.,{" "}
                  {r.priceGrossGrosze === 0 ? "bezpłatnie" : `${formatPrice(r.priceGrossGrosze)} ${r.mode === "CAPACITY" ? "za osobę" : "za termin"}`} ·{" "}
                  {r.sports.map((s) => SPORT_LABEL[s] ?? s).join(", ")}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-semibold">Dostęp</h3>
            <p className="text-ink-muted">
              Bilet otwiera tylko strefy: {facility.zones.map((z) => z.name).join(", ")}. Pozostała część szkoły jest niedostępna.
              {facility.rules.requiresStaff && " Zajęcia odbywają się wyłącznie przy dyżurze ratownika."}
            </p>
          </div>
          {(a11y.length > 0 || facility.accessibility?.notes) && (
            <div>
              <h3 className="text-sm font-semibold">Dostępność</h3>
              <p className="text-ink-muted">
                {a11y.join(" · ")}
                {facility.accessibility?.notes ? `${a11y.length ? ". " : ""}${String(facility.accessibility.notes)}` : ""}
              </p>
            </div>
          )}
        </CardBody>
      </Card>

      <Sheet open={!!choice} onClose={() => setChoice(null)} title="Potwierdź termin">
        {choice && <BookingSheetBody choice={choice} onClose={() => setChoice(null)} onConflict={() => setReloadKey((k) => k + 1)} />}
      </Sheet>
    </div>
  );
}
