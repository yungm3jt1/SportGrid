import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, route } from "@/server/http";
import { rotateDeviceToken } from "@/server/services/admin";

export const dynamic = "force-dynamic";

/** [v0.3] Operator: nowy token urządzenia HTTP_POLL (np. provisioning ESP32); poprzedni przestaje działać. */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req, ["OPERATOR"]);
  return json(await rotateDeviceToken(user, id, now()), { status: 201 });
});
