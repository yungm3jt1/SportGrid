import { json, route } from "@/server/http";
import { listSchools } from "@/server/services/catalog";

export const dynamic = "force-dynamic";

/** [v0.2+] Publiczne: fikcyjne szkoły-gospodarze i ich reguły. */
export const GET = route(async () => json({ items: await listSchools() }));
