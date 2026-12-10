import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { CreateResourceBody } from "@/lib/contracts/api";
import { createResource } from "@/server/services/admin";

export const dynamic = "force-dynamic";

/** [v0.3] Operator: zasób rezerwacyjny (EXCLUSIVE/CAPACITY, długość slotu, pojemność, cena, sporty, wymagane strefy). */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req, ["OPERATOR"]);
  return json(await createResource(user, id, await parseBody(req, CreateResourceBody), now()), { status: 201 });
});
