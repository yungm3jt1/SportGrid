import { RunAutomationBody } from "@/lib/contracts/control";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { runAutomationNow } from "@/server/services/automation";

export const dynamic = "force-dynamic";

/** [v0.4] CONTROL: „Uruchom teraz (test)” — ta sama ścieżka co harmonogram, idempotentne po requestId. */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req, ["OPERATOR"]);
  const { requestId } = await parseBody(req, RunAutomationBody);
  return json(await runAutomationNow(user, id, requestId, now()), { status: 202 });
});
