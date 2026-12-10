import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { CreateZonesBody } from "@/lib/contracts/api";
import { addZones } from "@/server/services/admin";

export const dynamic = "force-dynamic";

/** [v0.3] Operator: dodatkowe strefy dostępu obiektu. */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req, ["OPERATOR"]);
  return json(await addZones(user, id, (await parseBody(req, CreateZonesBody)).zones, now()), { status: 201 });
});
