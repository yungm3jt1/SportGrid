import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, route } from "@/server/http";
import { getDeviceDetail } from "@/server/services/control";
import { listAutomations, runControlTick } from "@/server/services/automation";

export const dynamic = "force-dynamic";

/** [v0.4] CONTROL: szczegóły ESP32 — łącze, wyjścia (zgłoszone vs zweryfikowane), polecenia, automatyzacje. */
export const GET = route<{ id: string }>(async (req, { id }) => {
  await requireUser(req, ["OPERATOR"]);
  const at = now();
  await runControlTick(at);
  return json(await getDeviceDetail(id, at, (deviceId, t) => listAutomations({ deviceId }, t)));
});
