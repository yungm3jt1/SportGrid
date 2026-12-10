import { CreateBlockBody } from "@/lib/contracts/api";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseBody, route } from "@/server/http";
import { createBlock } from "@/server/services/schedule";

export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  const user = await requireUser(req, ["OPERATOR", "SCHOOL"]);
  const block = await createBlock(user, await parseBody(req, CreateBlockBody), now());
  return json(block, { status: 201 });
});
