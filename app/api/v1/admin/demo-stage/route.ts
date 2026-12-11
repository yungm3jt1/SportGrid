import { z } from "zod";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { getDemoStageView, setDemoStage } from "@/server/services/demoStageAdmin";

export const dynamic = "force-dynamic";

const Body = z.object({ action: z.enum(["enable", "disable", "reset"]) });

/** Tryb prezentacji (tylko operator, tylko DEMO_MODE): stan. */
export const GET = route(async (req) => {
  await requireUser(req, ["OPERATOR"]);
  return json(await getDemoStageView());
});

/** Tryb prezentacji: włącz / wyłącz / wyczyść bilety konta demo. */
export const POST = route(async (req) => {
  const user = await requireUser(req, ["OPERATOR"]);
  const body = await parseBody(req, Body);
  return json(await setDemoStage(user, body.action, now()));
});
