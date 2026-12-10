import { BookingsQuery } from "@/lib/contracts/api";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseQuery, route } from "@/server/http";
import { listBookings } from "@/server/services/bookings";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const user = await requireUser(req);
  return json({ items: await listBookings(user, parseQuery(req, BookingsQuery), now()) });
});
