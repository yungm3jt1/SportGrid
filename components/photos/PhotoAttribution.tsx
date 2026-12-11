import { cn } from "../ui/cn";
import { OSM_ATTRIBUTION, type Facility, type FacilityPhoto } from "@/lib/client";

const link = "font-medium text-brand underline-offset-2 hover:underline";

/**
 * Atrybucja zdjęcia: autor + licencja (link) + strona pliku. Licencje CC wymagają wszystkich trzech,
 * więc pokazujemy je zawsze, także w panelu zarządcy (to samo widzi mieszkaniec w galerii).
 */
export function PhotoAttributionLine({ photo, className }: { photo: FacilityPhoto; className?: string }) {
  const a = photo.attribution;
  if (photo.source === "OWNER" || !a) {
    return <p className={className}>Zdjęcie: zarządca obiektu</p>;
  }
  return (
    <p className={className}>
      <span className="break-words">© {a.author}</span>
      {" · "}
      {a.licenceUrl ? (
        <a href={a.licenceUrl} target="_blank" rel="noopener noreferrer" className={link}>
          {a.licence}
        </a>
      ) : (
        a.licence
      )}
      {a.sourceUrl && (
        <>
          {" · "}
          <a href={a.sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>
            {photo.source === "OSM" ? "obiekt w OSM" : "strona pliku"}
            <span className="sr-only"> (otwiera się w nowej karcie)</span>
          </a>
        </>
      )}
    </p>
  );
}

/** Nota ODbL + „dane demonstracyjne” dla obiektów z OpenStreetMap; dla pilota nic nie renderuje. */
export function FacilityOriginNote({ facility, className }: { facility: Facility; className?: string }) {
  const o = facility.origin;
  if (o.source !== "OSM") return null;
  return (
    // <span class="block">, bo nota bywa wstawiana do opisu PageHeader, który już jest <p>.
    <span className={cn("block", className)}>
      Dane obiektu:{" "}
      <a href={OSM_ATTRIBUTION.url} target="_blank" rel="noopener noreferrer" className={link}>
        {OSM_ATTRIBUTION.label}
      </a>{" "}
      ({OSM_ATTRIBUTION.licence})
      {o.osmUrl && (
        <>
          {" · "}
          <a href={o.osmUrl} target="_blank" rel="noopener noreferrer" className={link}>
            obiekt w OSM
          </a>
        </>
      )}
      {o.dataNote && <> · {o.dataNote}</>}
      {!o.addressVerified && <> · adres do potwierdzenia</>}
    </span>
  );
}
