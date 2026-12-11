import { EnergySettingsBody } from "@/lib/contracts/control";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { updateEnergySettings } from "@/server/services/control";

export const dynamic = "force-dynamic";

/** [v0.4] CONTROL: cena energii do SZACUNKU (zł/kWh). */
export const PATCH = route(async (req) => {
  const user = await requireUser(req, ["OPERATOR"]);
  return json(await updateEnergySettings(user, await parseBody(req, EnergySettingsBody), now()));
});
