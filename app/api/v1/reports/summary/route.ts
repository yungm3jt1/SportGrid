import { ReportSummaryQuery } from "@/lib/contracts/api";
import { requireUser } from "@/server/auth";
import { json, parseQuery, route } from "@/server/http";
import { reportSummary } from "@/server/services/reports";

export const dynamic = "force-dynamic";

/** [v0.2+] Agregaty per obiekt/dzień (SQL). Operator, gmina (odczyt), szkoła (własne obiekty). */
export const GET = route(async (req) => {
  const user = await requireUser(req, ["OPERATOR", "MUNICIPAL", "SCHOOL"]);
  return json(await reportSummary(user, parseQuery(req, ReportSummaryQuery)));
});
