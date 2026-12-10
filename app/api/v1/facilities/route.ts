import { FacilitiesQuery } from "@/lib/contracts/api";
import { json, parseQuery, route } from "@/server/http";
import { listFacilities } from "@/server/services/catalog";

export const dynamic = "force-dynamic";

/** Publiczne — mieszkaniec może przeglądać obiekty bez logowania. */
export const GET = route(async (req) => json({ items: await listFacilities(parseQuery(req, FacilitiesQuery)) }));
