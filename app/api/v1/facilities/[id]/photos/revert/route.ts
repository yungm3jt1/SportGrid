import { RevertPhotosBody } from "@/lib/contracts/api";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { revertPhotos } from "@/server/services/photos";

export const dynamic = "force-dynamic";

/** [v0.5] Zarządca: usuwa wszystkie zdjęcia OWNER i odkrywa zewnętrzne ({ confirm: true } — ochrona przed pomyłką). */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req);
  await parseBody(req, RevertPhotosBody);
  return json(await revertPhotos(user, id, now()));
});
