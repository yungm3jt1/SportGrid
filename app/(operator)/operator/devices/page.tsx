"use client";

import { PageHeader } from "@/components/layout/StaffShell";
import { ControlDeviceList } from "@/components/control/ControlDeviceList";
import { DevicesPanel, EventsPanel } from "@/components/ops/DevicesAndEvents";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

export default function DispatchPage() {
  const catalog = useCatalog();
  return (
    <>
      <PageHeader
        title="Dyspozytornia"
        description="Stan zamków, bram i liczników w czasie zbliżonym do rzeczywistego (odpytywanie API). Dyspozytornia nie otwiera drzwi rezerwacji. Serwo zamka ESP32 można aktywować wyłącznie w szczegółach urządzenia CONTROL — każde polecenie jest zapisywane w dzienniku."
      />
      {catalog.loading ? (
        <SkeletonList rows={4} />
      ) : catalog.error ? (
        <ErrorState error={catalog.error} onRetry={catalog.refetch} />
      ) : (
        <div className="space-y-5">
          {/* Sekcja CONTROL: tylko lista i link do szczegółów — bez przycisków poleceń na tej stronie */}
          <ControlDeviceList />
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
