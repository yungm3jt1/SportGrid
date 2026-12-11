"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { PageHeader } from "@/components/layout/StaffShell";
import { FacilityOriginNote } from "@/components/photos/PhotoAttribution";
import { PhotoManager } from "@/components/photos/PhotoManager";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

const back = (
  <Link href="/operator/facilities" className="font-medium text-brand hover:underline">
    ← Obiekty
  </Link>
);

/** Zdjęcia obiektu (operator MOSiR) — własne zdjęcia mają pierwszeństwo przed Commons/OSM. */
export default function OperatorFacilityPhotosPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const catalog = useCatalog();
  const facility = catalog.data?.facilityById.get(id);

  if (catalog.loading) return <SkeletonList rows={4} />;
  if (catalog.error) return <ErrorState error={catalog.error} onRetry={catalog.refetch} />;
  if (!facility) {
    return (
      <>
        <PageHeader eyebrow={back} title="Zdjęcia" />
        <EmptyState title="Nie znaleziono obiektu" description={`Obiekt „${id}” nie istnieje lub został usunięty.`} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow={back}
        title={`Zdjęcia — ${facility.name}`}
        description={
          <>
            Zdjęcia widoczne dla mieszkańców w galerii obiektu. Pierwsze widoczne zdjęcie jest okładką na liście wyników.
            <FacilityOriginNote facility={facility} className="mt-1 text-sm" />
          </>
        }
      />
      <PhotoManager key={facility.id} facilityId={facility.id} facilityName={facility.name} />
    </>
  );
}
