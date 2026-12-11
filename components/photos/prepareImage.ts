/**
 * Przygotowanie zdjęcia zarządcy w przeglądarce (przed wysłaniem):
 * - odrzuca nieobsługiwane typy (np. GIF) zanim cokolwiek trafi na serwer,
 * - zmniejsza do ≤ 2048 px dłuższego boku (szybszy upload z telefonu, mniej danych w bazie),
 * - JPEG zawsze przechodzi przez canvas: serwer usuwa EXIF (prywatność GPS), więc obrót z EXIF
 *   musi zostać „wypalony” w pikselach tutaj, inaczej zdjęcie z telefonu leżałoby na boku.
 * Serwer i tak sprawdza wszystko ponownie (magic bytes, wymiary, rozmiar) — to tylko wygoda.
 */
import { PHOTO_LIMITS } from "@/lib/client";

export const MAX_LONG_SIDE = 2048;

export type AllowedMime = (typeof PHOTO_LIMITS.mimes)[number];

export interface PreparedImage {
  blob: Blob;
  /** nazwa z poprawnym rozszerzeniem (po ewentualnej konwersji do JPEG) */
  name: string;
  width: number;
  height: number;
  mime: AllowedMime;
}

/** Błąd walidacji po stronie przeglądarki — `message` jest gotowym polskim komunikatem. */
export class PhotoPrepareError extends Error {}

export const TYPE_LABEL = "JPEG, PNG lub WEBP";

export function isAllowedMime(type: string): type is AllowedMime {
  return (PHOTO_LIMITS.mimes as readonly string[]).includes(type);
}

export function formatMb(bytes: number): string {
  // Małe pliki w KB — „0 MB” przy podglądzie wyglądałoby na błąd.
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pl-PL", { maximumFractionDigits: 1 })} MB`;
}

function renameExt(name: string, ext: string): string {
  const base = name.replace(/\.[a-z0-9]{1,5}$/i, "") || "zdjecie";
  return `${base}.${ext}`;
}

/** Dekodowanie z uwzględnieniem orientacji EXIF; starsze przeglądarki bez opcji → zwykłe dekodowanie. */
async function decode(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    try {
      return await createImageBitmap(file);
    } catch {
      throw new PhotoPrepareError("Nie udało się odczytać obrazu — plik może być uszkodzony.");
    }
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new PhotoPrepareError("Nie udało się przetworzyć obrazu w przeglądarce."))), type, quality),
  );
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  if (!isAllowedMime(file.type)) {
    throw new PhotoPrepareError(`Nieobsługiwany format pliku „${file.name}”. Dozwolone: ${TYPE_LABEL}.`);
  }

  const bmp = await decode(file);
  try {
    const { width: w0, height: h0 } = bmp;
    if (Math.min(w0, h0) < PHOTO_LIMITS.minSide) {
      throw new PhotoPrepareError(`Zdjęcie „${file.name}” jest za małe (${w0}×${h0} px). Krótszy bok musi mieć co najmniej ${PHOTO_LIMITS.minSide} px.`);
    }

    const scale = Math.min(1, MAX_LONG_SIDE / Math.max(w0, h0));
    const width = Math.round(w0 * scale);
    const height = Math.round(h0 * scale);

    // PNG/WEBP w limitach zostają bez zmian (brak EXIF do wypalenia, brak strat jakości).
    if (file.type !== "image/jpeg" && scale === 1 && file.size <= PHOTO_LIMITS.maxBytes) {
      return { blob: file, name: file.name, width, height, mime: file.type as AllowedMime };
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new PhotoPrepareError("Przeglądarka nie pozwala przetworzyć obrazu.");
    // Przezroczystość PNG/WEBP w JPEG zrobiłaby się czarna — białe tło wygląda naturalnie.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, width, height);

    // Kolejne próby z niższą jakością — duże panoramy potrafią przekroczyć 5 MB nawet po zmniejszeniu.
    for (const q of [0.85, 0.72, 0.6]) {
      const blob = await toBlob(canvas, "image/jpeg", q);
      if (blob.size <= PHOTO_LIMITS.maxBytes) {
        return { blob, name: renameExt(file.name, "jpg"), width, height, mime: "image/jpeg" };
      }
    }
    throw new PhotoPrepareError(`Zdjęcie „${file.name}” jest za duże nawet po zmniejszeniu (limit ${formatMb(PHOTO_LIMITS.maxBytes)}). Wybierz mniejszy plik.`);
  } finally {
    bmp.close();
  }
}
