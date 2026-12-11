import { HeartbeatBody } from "@/lib/contracts/api";
import { requireDevice } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { heartbeat } from "@/server/services/access";
import { applyHeartbeatOutputs } from "@/server/services/control";

export const dynamic = "force-dynamic";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const device = await requireDevice(req, id);
  const body = await parseBody(req, HeartbeatBody);
  const at = now();
  const base = await heartbeat(device, body, at);
  // [v0.4] stany wyjść + telemetria; stare ciało (bez nowych pól) => odpowiedź jak dawniej
  const extra = await applyHeartbeatOutputs(device, body, at);
  return json({ ...base, ...extra });
});
