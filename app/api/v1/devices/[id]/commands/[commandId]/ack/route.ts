import { AckBody } from "@/lib/contracts/api";
import { requireDevice } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { ackCommand } from "@/server/services/access";

export const dynamic = "force-dynamic";

export const POST = route<{ id: string; commandId: string }>(async (req, { id, commandId }) => {
  const device = await requireDevice(req, id);
  return json(await ackCommand(device, commandId, await parseBody(req, AckBody), now()));
});
