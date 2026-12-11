import { UpdateAutomationBody } from "@/lib/contracts/control";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { updateAutomation } from "@/server/services/automation";

export const dynamic = "force-dynamic";

/** [v0.4] CONTROL: zmiana automatyzacji (także włącz/wyłącz przez `enabled`). */
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req, ["OPERATOR"]);
  return json(await updateAutomation(user, id, await parseBody(req, UpdateAutomationBody), now()));
});
