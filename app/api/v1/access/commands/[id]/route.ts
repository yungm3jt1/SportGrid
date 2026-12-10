import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, route } from "@/server/http";
import { getCommandStatus } from "@/server/services/access";

export const dynamic = "force-dynamic";

export const GET = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req, ["RESIDENT", "OPERATOR"]);
  return json(await getCommandStatus(user, id, now()));
});
