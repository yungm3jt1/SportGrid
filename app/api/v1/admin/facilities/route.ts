import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { CreateFacilityBody } from "@/lib/contracts/api";
import { createFacility } from "@/server/services/admin";

export const dynamic = "force-dynamic";

/** [v0.3] Operator: nowy obiekt + strefy dostępu. Startuje jako DISABLED, dopóki nie ma zasobów i godzin. */
export const POST = route(async (req) => {
  const user = await requireUser(req, ["OPERATOR"]);
  return json(await createFacility(user, await parseBody(req, CreateFacilityBody), now()), { status: 201 });
});
