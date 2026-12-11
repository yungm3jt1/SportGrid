/**
 * [v0.5] Zdjęcia obiektów — czyste reguły (bez bazy), wspólne dla mapperów, serwisu i importu.
 */
import type { Prisma } from "@prisma/client";

/** Wszystkie kolumny poza `bytes` — listy i katalog NIGDY nie ciągną pliku z bazy. */
export const PHOTO_LIST_SELECT = {
  id: true,
  facilityId: true,
  source: true,
  externalKey: true,
  url: true,
  sha256: true,
  mime: true,
  width: true,
  height: true,
  alt: true,
  caption: true,
  author: true,
  licence: true,
  licenceUrl: true,
  sourceUrl: true,
  position: true,
  hidden: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.FacilityPhotoSelect;

export type PhotoRow = Prisma.FacilityPhotoGetPayload<{ select: typeof PHOTO_LIST_SELECT }>;

/** Include dla katalogu: tylko widoczne (okładka liczona w JS przez orderPhotos). */
export const VISIBLE_PHOTOS_INCLUDE = {
  where: { hidden: false },
  select: PHOTO_LIST_SELECT,
} satisfies Prisma.Facility$photosArgs;

type Orderable = { source: string; position: number; createdAt: Date; id: string };

/**
 * Efektywna kolejność: zdjęcia zarządcy (OWNER) zawsze przed zewnętrznymi, w obu grupach wg position.
 * Remis rozstrzyga createdAt/id, żeby kolejność była deterministyczna (testy, okładka).
 */
export function orderPhotos<T extends Orderable>(photos: readonly T[]): T[] {
  const rank = (p: T) => (p.source === "OWNER" ? 0 : 1);
  return [...photos].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      a.position - b.position ||
      a.createdAt.getTime() - b.createdAt.getTime() ||
      a.id.localeCompare(b.id),
  );
}
