"use client";

import { useCallback, useMemo, useState } from "react";
import { useSession } from "@/components/auth/Session";
import { BookingSheetBody, type SlotChoice } from "@/components/resident/BookingSheet";
import { DayPicker, PartySizeStepper } from "@/components/resident/DayPicker";
import { FacilitySlots } from "@/components/resident/FacilitySlots";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Field";
import { Sheet } from "@/components/ui/Sheet";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/States";
import { addDaysYmd, formatYmd, plural, warsawDayRange, warsawYmd, type FacilityKind } from "@/lib/client";
import { useCatalog } from "@/lib/client/catalog";

type KindFilter = "ALL" | FacilityKind;

export default function SearchPage() {
  const { user, serverNow } = useSession();
  const today = useMemo(() => warsawYmd(new Date(serverNow())), [serverNow]);
  const [kind, setKind] = useState<KindFilter>("ALL");
  const [day, setDay] = useState(today);
  const [partySize, setPartySize] = useState(2);
  const [choice, setChoice] = useState<SlotChoice | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const catalog = useCatalog();

  const range = warsawDayRange(day);
  const facilities = (catalog.data?.facilities ?? []).filter((f) => kind === "ALL" || f.kind === kind);
  const onCount = useCallback((id: string, n: number | null) => setCounts((c) => (c[id] === n ? c : { ...c, [id]: n })), []);
  const reported = facilities.map((f) => counts[`${f.id}|${day}|${partySize}`]);
  const allEmpty = facilities.length > 0 && reported.every((n) => n !== undefined && !n);
  const nextDay = addDaysYmd(day, 1);
  const canGoNext = nextDay <= addDaysYmd(today, 6);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Znajdź wolny termin</h1>
        <p className="mt-0.5 text-sm text-ink-muted">Szkolne Orliki, sale i basen po lekcjach. Szkoła ma pierwszeństwo — pokazujemy tylko faktycznie wolne terminy.</p>
      </div>

      <section aria-label="Filtry" className="space-y-4 rounded-lg border border-line bg-surface p-4 shadow-card">
        <Segmented
          label="Rodzaj obiektu"
          value={kind}
          onChange={setKind}
          options={[
            { value: "ALL", label: "Wszystkie" },
            { value: "PITCH", label: "Orlik" },
            { value: "HALL", label: "Sala" },
            { value: "POOL", label: "Basen" },
            ...(catalog.data?.facilities.some((f) => f.kind === "OTHER") ? [{ value: "OTHER" as KindFilter, label: "Inne" }] : []),
          ]}
        />
        <DayPicker today={today} value={day} onChange={setDay} />
        <PartySizeStepper value={partySize} onChange={setPartySize} />
      </section>

      {catalog.loading ? (
        <SkeletonList rows={3} label="Ładowanie obiektów…" />
      ) : catalog.error ? (
        <ErrorState error={catalog.error} onRetry={catalog.refetch} />
      ) : (
        <div className="space-y-3">
          {reported.every((n) => n !== undefined) && !allEmpty && (
            <p className="text-sm text-ink-muted" aria-live="polite" data-testid="search-summary">
              {formatYmd(day)}, {partySize} os.: wolne terminy w {reported.filter((n) => n).length} z {facilities.length} obiektów ·{" "}
              {plural(reported.reduce<number>((a, n) => a + (n ?? 0), 0), "termin", "terminy", "terminów")} łącznie
            </p>
          )}
          {allEmpty && (
            <EmptyState
              title={`Brak wolnych terminów — ${formatYmd(day)}`}
              description={`Dla ${partySize} os. w wybranych obiektach nie ma już wolnych miejsc. Spróbuj innego dnia, mniejszej liczby osób lub innego rodzaju obiektu.`}
              action={
                canGoNext ? (
                  <Button variant="secondary" onClick={() => setDay(nextDay)}>
                    Sprawdź {formatYmd(nextDay)}
                  </Button>
                ) : kind !== "ALL" ? (
                  <Button variant="secondary" onClick={() => setKind("ALL")}>
                    Pokaż wszystkie obiekty
                  </Button>
                ) : undefined
              }
            />
          )}
          {facilities.map((f) => (
            <FacilitySlots
              key={f.id}
              facility={f}
              school={catalog.data!.schoolById.get(f.schoolId)}
              user={user}
              from={range.from}
              to={range.to}
              partySize={partySize}
              reloadKey={reloadKey}
              limit={8}
              onPick={setChoice}
              onCount={(id, n) => onCount(`${id}|${day}|${partySize}`, n)}
            />
          ))}
        </div>
      )}

      <Sheet open={!!choice} onClose={() => setChoice(null)} title="Potwierdź termin">
        {choice && <BookingSheetBody choice={choice} onClose={() => setChoice(null)} onConflict={() => setReloadKey((k) => k + 1)} />}
      </Sheet>
    </div>
  );
}
