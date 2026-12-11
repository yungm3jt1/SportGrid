import { OutputInputBody } from "@/lib/contracts/control";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { createOutput } from "@/server/services/control";

export const dynamic = "force-dynamic";

/** [v0.4] CONTROL: nowe wyjście GPIO (zmienia configVersion — ESP32 pobierze konfigurację). */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req, ["OPERATOR"]);
  return json(await createOutput(user, id, await parseBody(req, OutputInputBody), now()), { status: 201 });
});
