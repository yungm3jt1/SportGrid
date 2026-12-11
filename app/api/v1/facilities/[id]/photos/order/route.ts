import { ReorderPhotosBody } from "@/lib/contracts/api";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { reorderPhotos } from "@/server/services/photos";

export const dynamic = "force-dynamic";

/** [v0.5] Zarządca: nowa kolejność zdjęć OWNER (dokładnie ich zbiór) → lista jak przy ?all=1. */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req);
  const body = await parseBody(req, ReorderPhotosBody);
  return json(await reorderPhotos(user, id, body.ids, now()));
});
