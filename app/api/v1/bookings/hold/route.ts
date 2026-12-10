import { HoldBody } from "@/lib/contracts/api";
import { rateLimit, requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { createHold } from "@/server/services/bookings";

export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  const user = await requireUser(req, ["RESIDENT", "OPERATOR"]);
  rateLimit(`hold:${user.id}`, 20, 60_000);
  return json(await createHold(user, await parseBody(req, HoldBody), now()), { status: 201 });
});
