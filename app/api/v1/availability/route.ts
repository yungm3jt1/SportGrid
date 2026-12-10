import { AvailabilityQuery } from "@/lib/contracts/api";
import { now } from "@/server/clock";
import { json, parseQuery, route } from "@/server/http";
import { getAvailability } from "@/server/services/availability";

export const dynamic = "force-dynamic";

/** Publiczne. Faktycznie dostępne sloty: okna MOSiR minus szkoła/serwis/bufory/HOLD/CONFIRMED, z pojemnością. */
export const GET = route(async (req) => {
  const q = parseQuery(req, AvailabilityQuery);
  const items = await getAvailability({
    facilityId: q.facilityId,
    from: new Date(q.from),
    to: new Date(q.to),
    partySize: q.partySize,
    now: now(),
  });
  return json({ items });
});
