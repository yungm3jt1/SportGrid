/**
 * [v0.5] Wgrywanie zdjęcia zarządcy. XHR zamiast fetch, bo fetch nie raportuje postępu wysyłki
 * (pasek postępu w menedżerze zdjęć). Błędy mapowane na ApiError jak w http-transport.
 */
import type { FacilityPhoto } from "@/lib/contracts/domain";
import { ApiError } from "./errors";

export interface UploadPhotoMeta {
  alt: string;
  caption?: string;
}

export function uploadFacilityPhoto(
  facilityId: string,
  file: Blob,
  meta: UploadPhotoMeta,
  onProgress?: (p: number) => void,
  baseUrl: string = process.env.NEXT_PUBLIC_API_BASE ?? "/api/v1",
): Promise<FacilityPhoto> {
  return new Promise<FacilityPhoto>((resolve, reject) => {
    const form = new FormData();
    // Nazwa pliku ma znaczenie tylko informacyjne — serwer i tak rozpoznaje typ po magic bytes.
    form.append("file", file, file instanceof File ? file.name : "photo");
    form.append("alt", meta.alt);
    if (meta.caption !== undefined) form.append("caption", meta.caption);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${baseUrl}/facilities/${encodeURIComponent(facilityId)}/photos`);
    // same-origin: cookie sesji wysyłane domyślnie (withCredentials dotyczy tylko cross-origin)
    xhr.withCredentials = false;
    xhr.setRequestHeader("Accept", "application/json");

    if (onProgress) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) onProgress(Math.min(1, e.loaded / e.total));
      };
    }

    xhr.onload = () => {
      let json: unknown;
      try {
        json = xhr.responseText ? JSON.parse(xhr.responseText) : undefined;
      } catch {
        json = undefined;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve(json as FacilityPhoto);
        return;
      }
      const e = (json as { error?: { code?: string; message?: string; details?: Record<string, unknown> } })?.error;
      reject(new ApiError(xhr.status, e?.code ?? `HTTP_${xhr.status}`, e?.message ?? "", e?.details));
    };
    xhr.onerror = () => reject(new ApiError(0, "NETWORK", ""));
    xhr.onabort = () => reject(new DOMException("Przerwano wysyłanie", "AbortError"));

    xhr.send(form);
  });
}
