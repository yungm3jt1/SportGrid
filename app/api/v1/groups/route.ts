import { requireUser } from "@/server/auth";
import { json, route } from "@/server/http";
import { listGroups } from "@/server/services/catalog";

export const dynamic = "force-dynamic";

/** [v0.2+] Grupy sportowe. Mieszkaniec widzi tylko swoje. */
export const GET = route(async (req) => json({ items: await listGroups(await requireUser(req)) }));
