"use client";

import { ReportView } from "@/components/reports/ReportView";
import { Legacy, Tag } from "@/components/control-ui";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

/**
 * Zakładka „Raport pilotażu” w Finansach: realny raport backendu (wykorzystanie, rezerwacje, niezaspokojony popyt)
 * — ten sam ReportView co w /school i /municipal, osadzony bez zmian w Legacy.
 */
export function PilotReport() {
  const catalog = useCatalog();
  return (
    <section aria-labelledby="pilot-report-h" style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <h2 id="pilot-report-h" className="ttl" style={{ fontSize: 16, margin: 0 }}>
            Raport pilotażu
          </h2>
          <Tag kind="measured">Dane pilotażu · backend</Tag>
        </div>
        <p className="mut" style={{ fontSize: 12.5 }}>
          Wykorzystanie, rezerwacje i niezaspokojony popyt — policzone przez backend z danych syntetycznych.
        </p>
      </div>
      <Legacy>
        {catalog.loading ? <SkeletonList rows={4} /> : catalog.error ? <ErrorState error={catalog.error} onRetry={catalog.refetch} /> : <ReportView facilities={catalog.data!.facilities} />}
      </Legacy>
    </section>
  );
}
