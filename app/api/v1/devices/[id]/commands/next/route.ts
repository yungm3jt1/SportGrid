import { requireDevice } from "@/server/auth";
import { now } from "@/server/clock";
import { json, route } from "@/server/http";
import { nextCommand } from "@/server/services/access";

export const dynamic = "force-dynamic";

/** Token urządzenia (Bearer) ograniczony do :id. */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const device = await requireDevice(req, id);
  return json(await nextCommand(device, now()));
});
