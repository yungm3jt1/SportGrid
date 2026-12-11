import { RunsQuery } from "@/lib/contracts/control";
import { requireUser } from "@/server/auth";
import { json, parseQuery, route } from "@/server/http";
import { listRuns } from "@/server/services/automation";

export const dynamic = "force-dynamic";

/** [v0.4] CONTROL: historia wykonań automatyzacji (z powiązanym poleceniem). */
export const GET = route<{ id: string }>(async (req, { id }) => {
  await requireUser(req, ["OPERATOR"]);
  return json(await listRuns(id, parseQuery(req, RunsQuery).limit));
});
