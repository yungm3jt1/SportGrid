// Galeria obiektu: prawdziwe zdjęcia z API (Wikimedia Commons / OSM / zarządca) albo — gdy żadnego nie ma —
// jedna ilustracja rodzaju obiektu (public/demo/placeholders/<rodzaj>.svg). Pilot nie ma zdjęć, dopóki
// zarządca ich nie wgra; prototypowe „Zdjęcie 1..5” udawały galerię, której nie było.

import type { FacilityPhoto } from "@/lib/client";
import type { ContentKind } from "./content";

/** Zastępnik: ilustracja rodzaju obiektu (nie zdjęcie tego miejsca — mówi to podpis). */
export interface PlaceholderPhoto {
  placeholder: ContentKind;
  /** Tekst alternatywny i podpis ilustracji. */
  label: string;
}

/** Jeden slajd galerii: prawdziwe zdjęcie z API albo ilustracja rodzaju. */
export type GalleryPhoto = FacilityPhoto | PlaceholderPhoto;

export function isPlaceholder(p: GalleryPhoto): p is PlaceholderPhoto {
  return "placeholder" in p;
}

const KIND_WORD: Record<ContentKind, string> = { pool: "basenu", hall: "sali", pitch: "boiska" };

/** Ścieżka ilustracji rodzaju — statyczny plik, service worker trzyma go w cache (cache-first). */
export function placeholderSrc(kind: ContentKind): string {
  return `/demo/placeholders/${kind}.svg`;
}

export function placeholderPhoto(kind: ContentKind): PlaceholderPhoto {
  return { placeholder: kind, label: `Ilustracja ${KIND_WORD[kind]} — brak zdjęć tego obiektu` };
}

/**
 * Slajdy galerii. `fetched` = pełna lista z GET /facilities/:id/photos (undefined, dopóki nie przyszła);
 * do tego czasu pokazujemy okładkę z katalogu (`cover`), żeby pierwszy slajd nie zmieniał się po pobraniu.
 * Ukryte zdjęcia nigdy nie trafiają do galerii mieszkańca (serwer i tak ich nie zwraca bez ?all=1).
 */
export function galleryPhotos(kind: ContentKind, cover: FacilityPhoto | null, fetched: FacilityPhoto[] | undefined): GalleryPhoto[] {
  const visible = (fetched ?? (cover ? [cover] : [])).filter((p) => !p.hidden);
  return visible.length > 0 ? visible : [placeholderPhoto(kind)];
}
