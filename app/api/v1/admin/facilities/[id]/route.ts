import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { UpdateFacilityBody } from "@/lib/contracts/api";
import { updateFacility } from "@/server/services/admin";

export const dynamic = "force-dynamic";

/** [v0.3] Operator: status (aktywacja/serwis/wyłączenie), nazwa i reguły (limit osób, nadzór, bufor, tryb rezerwacji). */
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req, ["OPERATOR"]);
  return json(await updateFacility(user, id, await parseBody(req, UpdateFacilityBody), now()));
});
