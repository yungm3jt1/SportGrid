"use client";

import { PageHeader } from "@/components/layout/StaffShell";
import { DevicesPanel, EventsPanel } from "@/components/ops/DevicesAndEvents";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

export default function DispatchPage() {
  const catalog = useCatalog();
  return (
    <>
      <PageHeader
        title="Dyspozytornia"
        description="Stan zamków, bram i liczników w czasie zbliżonym do rzeczywistego (odpytywanie API). Panel nie otwiera drzwi zdalnie — otwarcie inicjuje wyłącznie właściciel ważnego biletu."
      />
      {catalog.loading ? (
        <SkeletonList rows={4} />
      ) : catalog.error ? (
        <ErrorState error={catalog.error} onRetry={catalog.refetch} />
      ) : (
        <div className="space-y-5">
          <DevicesPanel facilities={catalog.data!.facilities} />
          <EventsPanel facilities={catalog.data!.facilities} />
          <p className="text-xs text-ink-muted">
            Licznik wejść to anonimowy szacunek (bez rozpoznawania osób) — rozbieżność jest alertem dla obsługi, nie podstawą do blokady ani oskarżenia.
          </p>
        </div>
      )}
    </>
  );
}
