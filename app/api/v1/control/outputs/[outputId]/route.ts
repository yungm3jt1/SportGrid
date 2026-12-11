import { OutputPatchBody } from "@/lib/contracts/control";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { updateOutput } from "@/server/services/control";

export const dynamic = "force-dynamic";

/** [v0.4] CONTROL: zmiana konfiguracji wyjścia (GPIO, kąty, czujnik, moc nominalna, włączenie). Klucz niezmienny. */
export const PATCH = route<{ outputId: string }>(async (req, { outputId }) => {
  const user = await requireUser(req, ["OPERATOR"]);
  return json(await updateOutput(user, outputId, await parseBody(req, OutputPatchBody), now()));
});
