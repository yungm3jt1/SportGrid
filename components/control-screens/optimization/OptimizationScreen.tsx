"use client";

import { AllocationCompare } from "@/components/allocation/AllocationCompare";
import { BenchmarkPanel } from "@/components/allocation/BenchmarkPanel";
import { href, Legacy, PageHead, Screen, TabLinks, Tag, useScreenTitle } from "@/components/control-ui";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";
import { Recommendations } from "./Recommendations";

export type OptSection = "recs" | "allocation";

const SECTIONS: readonly (readonly [OptSection, string])[] = [
  ["recs", "Rekomendacje"],
  ["allocation", "Dopasowanie terminów"],
];

/**
 * Optymalizacja (CONTROL): sekcja „Rekomendacje” (demo 1:1 z projektu) i „Dopasowanie terminów” —
 * realny przydział terminów z backendu (POST /optimizer/recommend + benchmark), osadzony w Legacy bez zmian
 * komponentów (te same działają w /school i /municipal). Sekcje to osobne adresy: /operator/optimization i /operator/allocation.
 */
export function OptimizationScreen({ section }: { section: OptSection }) {
  useScreenTitle(section === "allocation" ? "Dopasowanie terminów" : "Optymalizacja");
  return (
    <Screen>
      <PageHead
        title="Optymalizacja"
        demo={section === "recs"}
        sub="Silnik rekomendacji: wykrywa koszty do uniknięcia i niewykorzystany przychód, liczy zwrot i prowadzi do wdrożenia"
      />
      <TabLinks items={SECTIONS} value={section} hrefFor={(k) => (k === "allocation" ? href.allocation() : href.optimization())} label="Sekcje optymalizacji" />
      {section === "recs" ? <Recommendations /> : <AllocationSection />}
    </Screen>
  );
}

/** Realne dopasowanie terminów (algorytm vs FIFO) + benchmark — dane pilotażu liczone przez backend. */
function AllocationSection() {
  const catalog = useCatalog();
  return (
    <section aria-labelledby="alloc-h" style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <h2 id="alloc-h" className="ttl" style={{ fontSize: 16, margin: 0 }}>
            Dopasowanie terminów
          </h2>
          <Tag kind="measured">Dane pilotażu · backend</Tag>
        </div>
        <p className="mut" style={{ fontSize: 12.5 }}>
          Algorytm przydziela zgłoszenia grup i mieszkańców do wolnych terminów w obiektach przyszkolnych tak, by obsłużyć jak najwięcej z nich — z pierwszeństwem szkoły,
          limitami pojemności, budżetem i preferencjami. Porównanie z FIFO na tych samych danych.
        </p>
      </div>
      <Legacy>
        {catalog.loading ? (
          <SkeletonList rows={5} />
        ) : catalog.error ? (
          <ErrorState error={catalog.error} onRetry={catalog.refetch} />
        ) : (
          <div className="space-y-5">
            <AllocationCompare catalog={catalog.data!} />
            <BenchmarkPanel />
          </div>
        )}
      </Legacy>
    </section>
  );
}
