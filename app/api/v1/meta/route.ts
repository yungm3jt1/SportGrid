import { now } from "@/server/clock";
import { json, route } from "@/server/http";
import { dataSourceInfo } from "@/server/services/catalog";

export const dynamic = "force-dynamic";

/** [v0.2+] Pochodzenie danych (SYNTHETIC_DEMO), seed, data kotwicy, czas serwera. Publiczne. */
export const GET = route(async () => json(await dataSourceInfo(now())));
