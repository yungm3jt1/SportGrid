"use client";

import Link from "next/link";
import { FacilityWizard } from "@/components/facilities/FacilityWizard";
import { PageHeader } from "@/components/layout/StaffShell";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

export default function NewFacilityPage() {
  const catalog = useCatalog();
  return (
    <>
      <Link href="/operator/facilities" className="mb-3 inline-flex text-sm font-medium text-brand hover:underline">
        ← Obiekty
      </Link>
      <PageHeader
        title="Nowy obiekt"
        description="Ten sam system obsłuży Orlik, salę z kilkoma niezależnymi przestrzeniami i basen sprzedawany na miejsca — różnią się tylko konfiguracją."
      />
      {catalog.loading ? (
        <SkeletonList rows={4} />
      ) : catalog.error ? (
        <ErrorState error={catalog.error} onRetry={catalog.refetch} />
      ) : catalog.data!.schools.length === 0 ? (
        <EmptyState title="Brak szkół" description="Obiekt musi mieć szkołę-gospodarza." />
      ) : (
        <FacilityWizard schools={catalog.data!.schools} />
      )}
    </>
  );
}
