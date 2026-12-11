import { UpdateDeviceBody } from "@/lib/contracts/control";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { updateDevice } from "@/server/services/admin";

export const dynamic = "force-dynamic";

/** [v0.4] Operator: przypisanie urządzenia do obiektu/strefy (lub zmiana nazwy) — audyt DEVICE_REASSIGNED. */
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req, ["OPERATOR"]);
  return json(await updateDevice(user, id, await parseBody(req, UpdateDeviceBody), now()));
});
