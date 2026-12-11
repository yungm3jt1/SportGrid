import { ControlCommandBody } from "@/lib/contracts/control";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { createOutputCommand } from "@/server/services/control";

export const dynamic = "force-dynamic";

/**
 * [v0.4] CONTROL: polecenie dla wyjścia ESP32. 202 = zapisane i czeka na urządzenie, 200 = powtórka idempotentna.
 * Polityka: OPERATOR może aktywować serwo SERVO_ACCESS (audyt w Event) — /access/unlock pozostaje tylko dla mieszkańca.
 */
export const POST = route<{ outputId: string }>(async (req, { outputId }) => {
  const user = await requireUser(req, ["OPERATOR"]);
  const body = await parseBody(req, ControlCommandBody);
  const r = await createOutputCommand(user, outputId, body, req.headers.get("idempotency-key"), now());
  return json({ command: r.command }, { status: r.status });
});
