import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { CreateSchoolBody } from "@/lib/contracts/api";
import { createSchool } from "@/server/services/admin";

export const dynamic = "force-dynamic";

/** [v0.3] Operator: nowa szkoła-gospodarz (reguły okien, wyprzedzenie, święta). */
export const POST = route(async (req) => {
  const user = await requireUser(req, ["OPERATOR"]);
  return json(await createSchool(user, await parseBody(req, CreateSchoolBody), now()), { status: 201 });
});
