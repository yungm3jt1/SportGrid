import { RecommendBody } from "@/lib/contracts/api";
import type { DemandRequest } from "@/lib/contracts/domain";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { recommend } from "@/server/services/optimizer";

export const dynamic = "force-dynamic";

/** Operator. Rekomendacje read-only — zatwierdzenie przez POST /bookings/hold. */
export const POST = route(async (req) => {
  await requireUser(req, ["OPERATOR"]);
  const body = await parseBody(req, RecommendBody);
  return json(await recommend({ ...body, requests: body.requests as DemandRequest[] }, now()));
});
