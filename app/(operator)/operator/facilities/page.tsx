"use client";

import Link from "next/link";
import { FacilityList } from "@/components/facilities/FacilityList";
import { PageHeader } from "@/components/layout/StaffShell";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

export default function FacilitiesPage() {
  const catalog = useCatalog();
  return (
    <>
      <PageHeader
        title="Obiekty"
        description="Konfiguracja infrastruktury: zasoby do rezerwacji, tryb (na wyłączność / na miejsca), długość terminu, ceny, nadzór, strefy dostępu i urządzenia."
        actions={
          <Link href="/operator/facilities/new" className="inline-flex h-10 items-center rounded-md bg-brand px-4 font-medium text-white hover:bg-brand-hover" data-testid="add-facility">
            + Dodaj obiekt
          </Link>
        }
      />
      {catalog.loading ? <SkeletonList rows={4} /> : catalog.error ? <ErrorState error={catalog.error} onRetry={catalog.refetch} /> : <FacilityList catalog={catalog.data!} onChanged={catalog.refetch} />}
    </>
  );
}
