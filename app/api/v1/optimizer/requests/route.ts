import { OptimizerRequestsQuery } from "@/lib/contracts/api";
import { requireUser } from "@/server/auth";
import { json, parseQuery, route } from "@/server/http";
import { listDemandRequests } from "@/server/services/catalog";

export const dynamic = "force-dynamic";

/** [v0.2+] Zgłoszony popyt (DemandRequest[]) z bazy — dane syntetyczne. Gmina: bez ID mieszkańców. */
export const GET = route(async (req) => {
  const user = await requireUser(req, ["OPERATOR", "MUNICIPAL"]);
  return json({ items: await listDemandRequests(user, parseQuery(req, OptimizerRequestsQuery)) });
});
