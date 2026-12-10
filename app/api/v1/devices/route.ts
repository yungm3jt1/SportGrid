import { DevicesQuery } from "@/lib/contracts/api";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseQuery, route } from "@/server/http";
import { listDevices } from "@/server/services/catalog";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const user = await requireUser(req);
  return json({ items: await listDevices(user, parseQuery(req, DevicesQuery), now()) });
});
