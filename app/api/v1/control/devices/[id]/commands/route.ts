import { ControlCommandsQuery } from "@/lib/contracts/control";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseQuery, route } from "@/server/http";
import { listCommands } from "@/server/services/control";

export const dynamic = "force-dynamic";

/** [v0.4] CONTROL: historia poleceń urządzenia (najnowsze pierwsze). */
export const GET = route<{ id: string }>(async (req, { id }) => {
  await requireUser(req, ["OPERATOR"]);
  return json(await listCommands(id, parseQuery(req, ControlCommandsQuery), now()));
});
