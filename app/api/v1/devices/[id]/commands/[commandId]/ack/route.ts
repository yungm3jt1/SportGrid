import { AckBody } from "@/lib/contracts/api";
import { requireDevice } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { ackAny } from "@/server/services/control";

export const dynamic = "force-dynamic";

/** ACK: najpierw UNLOCK (AccessCommand, logika bez zmian), potem [v0.4] polecenia wyjść (DeviceCommand). */
export const POST = route<{ id: string; commandId: string }>(async (req, { id, commandId }) => {
  const device = await requireDevice(req, id);
  return json(await ackAny(device, commandId, await parseBody(req, AckBody), now()));
});
