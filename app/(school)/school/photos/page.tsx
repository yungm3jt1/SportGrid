"use client";

import { useState } from "react";
import { useSession } from "@/components/auth/Session";
import { PageHeader } from "@/components/layout/StaffShell";
import { FacilityOriginNote } from "@/components/photos/PhotoAttribution";
import { PhotoManager } from "@/components/photos/PhotoManager";
import { SelectField } from "@/components/ui/Field";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

/** Zdjęcia obiektów szkoły — tylko własne obiekty (serwer i tak odrzuci cudze: 403). */
export default function SchoolPhotosPage() {
  const { user } = useSession();
  const catalog = useCatalog();
  const own = catalog.data?.facilities.filter((f) => f.schoolId === user.schoolId) ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const facility = own.find((f) => f.id === picked) ?? own[0];

  return (
    <>
      <PageHeader
        title="Zdjęcia obiektów"
        description="Dodaj zdjęcia, które mieszkańcy zobaczą w aplikacji. Twoje zdjęcia wyświetlają się przed zdjęciami z Wikimedia Commons."
      />
      {catalog.loading ? (
        <SkeletonList rows={4} />
      ) : catalog.error ? (
        <ErrorState error={catalog.error} onRetry={catalog.refetch} />
      ) : !facility ? (
        <EmptyState title="Brak obiektów" description="Do Twojej szkoły nie jest przypisany żaden obiekt sportowy." />
      ) : (
        <div className="space-y-6">
          {own.length > 1 && (
            <div className="max-w-md">
              <SelectField
                label="Obiekt"
                value={facility.id}
                onChange={(e) => setPicked(e.target.value)}
                options={own.map((f) => ({ value: f.id, label: f.name }))}
              />
            </div>
          )}
          <div>
            <h2 className="text-xl font-semibold text-ink">{facility.name}</h2>
            <p className="text-sm text-ink-muted">{facility.addressLabel}</p>
            <FacilityOriginNote facility={facility} className="mt-1 text-sm text-ink-muted" />
          </div>
          {/* key — przełączenie obiektu czyści kolejkę wysyłki i stan potwierdzeń poprzedniego */}
          <PhotoManager key={facility.id} facilityId={facility.id} facilityName={facility.name} />
        </div>
      )}
    </>
  );
}
