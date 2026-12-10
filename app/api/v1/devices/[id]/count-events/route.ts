import { CountEventBody } from "@/lib/contracts/api";
import { requireDevice } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { recordCountEvent } from "@/server/services/access";

export const dynamic = "force-dynamic";

/** Anonimowe zdarzenia licznika (bez obrazu/biometrii). Deduplikacja po eventId. */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const device = await requireDevice(req, id);
  return json(await recordCountEvent(device, await parseBody(req, CountEventBody), now()));
});
