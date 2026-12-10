import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { OpeningHoursBody } from "@/lib/contracts/api";
import { setOpeningHours } from "@/server/services/admin";

export const dynamic = "force-dynamic";

/** [v0.3] Operator: tygodniowe godziny udostępnienia (okna MOSiR/dyżuru) materializowane na zakres dat (≤ 92 dni). Idempotentne. */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req, ["OPERATOR"]);
  return json(await setOpeningHours(user, id, await parseBody(req, OpeningHoursBody), now()), { status: 201 });
});
