"use client";

import { PageHeader } from "@/components/layout/StaffShell";
import { ReportView } from "@/components/reports/ReportView";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

export default function MunicipalReportPage() {
  const catalog = useCatalog();
  return (
    <>
      <PageHeader
        title="Raport pilotażu „Sport po dzwonku”"
        description="Podgląd tylko do odczytu. Pięć obiektów przyszkolnych; cel pilotażu to wyższe wykorzystanie popołudni bez naruszania funkcji szkoły. Liczby pochodzą z danych syntetycznych."
      />
      {catalog.loading ? <SkeletonList rows={4} /> : catalog.error ? <ErrorState error={catalog.error} onRetry={catalog.refetch} /> : <ReportView facilities={catalog.data!.facilities} />}
    </>
  );
}
