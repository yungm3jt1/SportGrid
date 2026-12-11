import { AutomationsQuery, CreateAutomationBody } from "@/lib/contracts/control";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, parseQuery, route } from "@/server/http";
import { createAutomation, listAutomations, runControlTick } from "@/server/services/automation";

export const dynamic = "force-dynamic";

/** [v0.4] CONTROL: automatyzacje wyłączania światła (harmonogram / reguła). */
export const GET = route(async (req) => {
  await requireUser(req, ["OPERATOR"]);
  const at = now();
  await runControlTick(at);
  return json({ items: await listAutomations(parseQuery(req, AutomationsQuery), at), serverNow: at.toISOString() });
});

export const POST = route(async (req) => {
  const user = await requireUser(req, ["OPERATOR"]);
  return json(await createAutomation(user, await parseBody(req, CreateAutomationBody), now()), { status: 201 });
});
