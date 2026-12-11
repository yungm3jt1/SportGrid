import { EnergyQuery } from "@/lib/contracts/control";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseQuery, route } from "@/server/http";
import { energyEstimate } from "@/server/services/control";

export const dynamic = "force-dynamic";

/** [v0.4] CONTROL: SZACOWANY unikniony koszt energii (moc nominalna × czas × cena) — nie pomiar. */
export const GET = route(async (req) => {
  await requireUser(req, ["OPERATOR"]);
  return json(await energyEstimate(parseQuery(req, EnergyQuery), now()));
});
