import { rateLimit, requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, route } from "@/server/http";
import { getTicket } from "@/server/services/bookings";

export const dynamic = "force-dynamic";

/** Kod biletu tylko dla właściciela; nigdy nie jest logowany. */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req);
  rateLimit(`ticket:${user.id}`, 30, 60_000);
  return json(await getTicket(user, id, now()));
});
