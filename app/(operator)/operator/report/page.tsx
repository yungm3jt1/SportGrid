"use client";

import { PageHeader } from "@/components/layout/StaffShell";
import { ReportView } from "@/components/reports/ReportView";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

export default function OperatorReportPage() {
  const catalog = useCatalog();
  return (
    <>
      <PageHeader title="Raport pilotażu" description="Wykorzystanie, rezerwacje i niezaspokojony popyt — policzone przez backend z danych syntetycznych." />
      {catalog.loading ? <SkeletonList rows={4} /> : catalog.error ? <ErrorState error={catalog.error} onRetry={catalog.refetch} /> : <ReportView facilities={catalog.data!.facilities} />}
    </>
  );
}
