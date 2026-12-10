import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { CreateDeviceBody } from "@/lib/contracts/api";
import { createDevice } from "@/server/services/admin";

export const dynamic = "force-dynamic";

/** [v0.3] Operator: urządzenie w strefie. HTTP_POLL zwraca token urządzenia JEDNORAZOWO (w bazie tylko hash). */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req, ["OPERATOR"]);
  return json(await createDevice(user, id, await parseBody(req, CreateDeviceBody), now()), { status: 201 });
});
