// DEMO: zdjęcia obiektów jako placeholdery "Zdjęcie 1".."Zdjęcie 5" — usunie je pole `photos` w Facility z /api/v1 (albo pliki public/demo/facilities/<id>/<n>.jpg).

export interface DemoPhoto {
  /** "Zdjęcie 1" — tekst placeholdera i alt. */
  label: string;
  /** Docelowy plik; dopóki go nie ma, UI pokazuje placeholder (src = null). */
  src: string | null;
}

export const PHOTOS_PER_FACILITY = 5;

/** Kształt gotowy na prawdziwe pliki: wystarczy wgrać JPG i wywołać z `hasFiles = true`. */
export function facilityPhotos(facilityId: string, hasFiles = false): DemoPhoto[] {
  return Array.from({ length: PHOTOS_PER_FACILITY }, (_, i) => ({
    label: `Zdjęcie ${i + 1}`,
    src: hasFiles ? `/demo/facilities/${encodeURIComponent(facilityId)}/${i + 1}.jpg` : null,
  }));
}
