import { ControlDevicesQuery } from "@/lib/contracts/control";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseQuery, route } from "@/server/http";
import { listControlDevices } from "@/server/services/control";
import { runControlTick } from "@/server/services/automation";

export const dynamic = "force-dynamic";

/** [v0.4] CONTROL: urządzenia ESP32 (HTTP_POLL z wyjściami). Tylko OPERATOR. */
export const GET = route(async (req) => {
  await requireUser(req, ["OPERATOR"]);
  const at = now();
  await runControlTick(at);
  return json(await listControlDevices(parseQuery(req, ControlDevicesQuery), at));
});
