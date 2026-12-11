import { PHOTO_LIMITS, PhotoListQuery } from "@/lib/contracts/api";
import { optionalUser } from "@/server/auth";
import { now } from "@/server/clock";
import { AppError, err } from "@/server/errors";
import { json, parseQuery, route } from "@/server/http";
import { addOwnerPhoto, listPhotos, requirePhotoManager, UPLOAD_OVERHEAD_BYTES } from "@/server/services/photos";

export const dynamic = "force-dynamic";

/** [v0.5] Publiczne: zdjęcia w efektywnej kolejności. ?all=1 (tylko zarządca) dołącza ukryte. */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const q = parseQuery(req, PhotoListQuery);
  return json(await listPhotos(id, await optionalUser(req), q.all === "1"));
});

const MAX_BODY = PHOTO_LIMITS.maxBytes + UPLOAD_OVERHEAD_BYTES;
const tooLarge = () => new AppError("PAYLOAD_TOO_LARGE", "Plik jest za duży (maks. 5 MB)");

/** Czyta ciało z twardym limitem — nawet bez Content-Length (chunked) nie buforujemy więcej niż MAX_BODY. */
async function readLimited(req: Request): Promise<Uint8Array> {
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_BODY) {
      await reader.cancel().catch(() => undefined);
      throw tooLarge();
    }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** [v0.5] OPERATOR albo SCHOOL-właściciel: multipart/form-data { file, alt, caption? } → 201 FacilityPhoto. */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await optionalUser(req);
  // uprawnienia PRZED czytaniem pliku — obcy nie zmusi serwera do buforowania 5 MB
  await requirePhotoManager(user, id);
  const declared = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_BODY) throw tooLarge();
  const contentType = req.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data/i.test(contentType)) throw err.badRequest("Oczekiwano multipart/form-data");

  const raw = await readLimited(req);
  let form: FormData;
  try {
    form = await new Response(new Uint8Array(raw), { headers: { "content-type": contentType } }).formData();
  } catch {
    throw err.badRequest("Nieprawidłowe dane formularza");
  }
  const file = form.get("file");
  if (!file || typeof file === "string") throw err.validation("Brak pliku (pole „file”)");
  if (file.size > PHOTO_LIMITS.maxBytes) throw tooLarge();
  const alt = String(form.get("alt") ?? "").trim();
  if (alt.length < 1 || alt.length > 200) throw err.validation("Opis alternatywny jest wymagany (1–200 znaków)", { field: "alt" });
  const captionRaw = form.get("caption");
  const caption = typeof captionRaw === "string" ? captionRaw.trim() : "";
  if (caption.length > 200) throw err.validation("Podpis może mieć najwyżej 200 znaków", { field: "caption" });

  const photo = await addOwnerPhoto(
    user!,
    id,
    { bytes: new Uint8Array(await file.arrayBuffer()), declaredMime: file.type || null, alt, caption: caption || null },
    now(),
  );
  return json(photo, { status: 201 });
});
