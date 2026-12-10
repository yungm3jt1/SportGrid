import { CancelBody } from "@/lib/contracts/api";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { cancelBooking } from "@/server/services/bookings";

export const dynamic = "force-dynamic";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req);
  const body = await parseBody(req, CancelBody);
  return json(await cancelBooking(user, id, body.reason, now()));
});
