import { requireUser } from "@/server/auth";
import { json, route } from "@/server/http";
import { toUser } from "@/server/mappers";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => json(toUser(await requireUser(req))));
