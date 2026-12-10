import { UnlockBody } from "@/lib/contracts/api";
import { rateLimit, requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { requestUnlock } from "@/server/services/access";

export const dynamic = "force-dynamic";

/** 202: polecenie przyjęte (PENDING). Sukces dopiero po ACK — patrz GET /access/commands/:id. */
export const POST = route(async (req) => {
  const user = await requireUser(req, ["RESIDENT"]);
  rateLimit(`unlock:${user.id}`, 10, 60_000);
  return json(await requestUnlock(user, await parseBody(req, UnlockBody), now()), { status: 202 });
});
