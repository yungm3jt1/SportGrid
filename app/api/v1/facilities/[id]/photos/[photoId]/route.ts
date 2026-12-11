import { UpdatePhotoBody } from "@/lib/contracts/api";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { deletePhoto, updatePhoto } from "@/server/services/photos";

export const dynamic = "force-dynamic";

/** [v0.5] Zarządca: ukryj/pokaż, alt, podpis. Zdjęcie musi należeć do obiektu z URL (inaczej 404). */
export const PATCH = route<{ id: string; photoId: string }>(async (req, { id, photoId }) => {
  const user = await requireUser(req);
  return json(await updatePhoto(user, id, photoId, await parseBody(req, UpdatePhotoBody), now()));
});

/** [v0.5] Zarządca: usuwa wyłącznie zdjęcia OWNER (zewnętrzne można tylko ukryć → 409). */
export const DELETE = route<{ id: string; photoId: string }>(async (req, { id, photoId }) => {
  const user = await requireUser(req);
  return json(await deletePhoto(user, id, photoId, now()));
});
