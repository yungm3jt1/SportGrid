import { EventsQuery } from "@/lib/contracts/api";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseQuery, route } from "@/server/http";
import { listEvents } from "@/server/services/catalog";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const user = await requireUser(req, ["OPERATOR", "SCHOOL"]);
  return json({ items: await listEvents(user, parseQuery(req, EventsQuery), now()) });
});
