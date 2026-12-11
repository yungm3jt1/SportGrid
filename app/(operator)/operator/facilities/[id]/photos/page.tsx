"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { PageHeader } from "@/components/layout/StaffShell";
import { FacilityOriginNote } from "@/components/photos/PhotoAttribution";
import { PhotoManager } from "@/components/photos/PhotoManager";
import { EmptyState, ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";
import { Legacy } from "@/components/control-ui/Page";

/** powrót do widoku obiektu (G2: wejście z Obiekt / Obiekty pilotażowe) */
const backTo = (id: string) => (
  <Link href={`/operator/facilities/${encodeURIComponent(id)}`} className="font-medium text-brand hover:underline">
    ← Obiekt
  </Link>
);

/** [CONTROL] w powłoce CONTROL (Legacy), wejście z Obiekt → Ustawienia (G2).
 * Zdjęcia obiektu (operator MOSiR) — własne zdjęcia mają pierwszeństwo przed Commons/OSM. */
export default function OperatorFacilityPhotosPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const catalog = useCatalog();
  const facility = catalog.data?.facilityById.get(id);

  if (catalog.loading) return <Legacy><SkeletonList rows={4} /></Legacy>;
  if (catalog.error) return <Legacy><ErrorState error={catalog.error} onRetry={catalog.refetch} /></Legacy>;
  if (!facility) {
    return (
      <Legacy>
        <PageHeader eyebrow={backTo(id)} title="Zdjęcia" />
        <EmptyState title="Nie znaleziono obiektu" description={`Obiekt „${id}” nie istnieje lub został usunięty.`} />
      </Legacy>
    );
  }

  return (
    <Legacy>
      <PageHeader
        eyebrow={backTo(id)}
        title={`Zdjęcia — ${facility.name}`}
        description={
          <>
            Zdjęcia widoczne dla mieszkańców w galerii obiektu. Pierwsze widoczne zdjęcie jest okładką na liście wyników.
            <FacilityOriginNote facility={facility} className="mt-1 text-sm" />
          </>
        }
      />
      <PhotoManager key={facility.id} facilityId={facility.id} facilityName={facility.name} />
    </Legacy>
  );
}
