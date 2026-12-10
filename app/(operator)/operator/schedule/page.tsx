"use client";

import { PageHeader } from "@/components/layout/StaffShell";
import { ScheduleBoard } from "@/components/schedule/ScheduleBoard";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

export default function OperatorSchedulePage() {
  const catalog = useCatalog();
  return (
    <>
      <PageHeader title="Harmonogram zbiorczy" description="Warstwa szkoły i MOSiR dla wszystkich pięciu obiektów pilotażu. Okna MOSiR i serwis dodaje operator; zajęcia szkolne — szkoła." />
      {catalog.loading ? (
        <SkeletonList rows={4} />
      ) : catalog.error ? (
        <ErrorState error={catalog.error} onRetry={catalog.refetch} />
      ) : (
        <ScheduleBoard facilities={catalog.data!.facilities} allowedTypes={["OPERATOR", "MAINTENANCE"]} />
      )}
    </>
  );
}
