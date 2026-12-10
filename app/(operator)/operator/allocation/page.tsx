"use client";

import { AllocationCompare } from "@/components/allocation/AllocationCompare";
import { BenchmarkPanel } from "@/components/allocation/BenchmarkPanel";
import { PageHeader } from "@/components/layout/StaffShell";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

export default function AllocationPage() {
  const catalog = useCatalog();
  return (
    <>
      <PageHeader
        title="Dopasowanie terminów"
        description="Algorytm przydziela zgłoszenia grup i mieszkańców do wolnych terminów w obiektach przyszkolnych tak, by obsłużyć jak najwięcej z nich — z pierwszeństwem szkoły, limitami pojemności, budżetem i preferencjami. Porównanie z FIFO na tych samych danych."
      />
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
    </>
  );
}
