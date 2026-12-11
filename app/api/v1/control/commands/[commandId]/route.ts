import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, route } from "@/server/http";
import { getCommand } from "@/server/services/control";

export const dynamic = "force-dynamic";

/** [v0.4] CONTROL: status polecenia (z leniwym wygaszaniem TTL). „Potwierdzone” wyłącznie przy ACKED. */
export const GET = route<{ commandId: string }>(async (req, { commandId }) => {
  await requireUser(req, ["OPERATOR"]);
  return json(await getCommand(commandId, now()));
});
