import { requireDevice } from "@/server/auth";
import { now } from "@/server/clock";
import { json, route } from "@/server/http";
import { nextCommand } from "@/server/services/access";
import { markPolled, nextDeviceCommand } from "@/server/services/control";
import { runControlTick } from "@/server/services/automation";

export const dynamic = "force-dynamic";

/**
 * Token urządzenia (Bearer) ograniczony do :id.
 * Bez `?v=2` — zachowanie i odpowiedź jak dotąd (tylko UNLOCK; stary firmware i symulator).
 * [v0.4] `?v=2` — także polecenia wyjść (SET_OUTPUT/PULSE_SERVO) + configVersion; poll uruchamia tick CONTROL.
 */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const device = await requireDevice(req, id);
  const at = now();
  if (new URL(req.url).searchParams.get("v") !== "2") return json(await nextCommand(device, at));
  const fresh = await markPolled(device, at);
  await runControlTick(at, { deviceId: id });
  return json(await nextDeviceCommand(fresh, at));
});
