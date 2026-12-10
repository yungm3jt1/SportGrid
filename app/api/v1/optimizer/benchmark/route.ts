import { BenchmarkQuery } from "@/lib/contracts/api";
import { requireUser } from "@/server/auth";
import { json, parseQuery, route } from "@/server/http";
import { benchmark } from "@/server/services/optimizer";

export const dynamic = "force-dynamic";

/**
 * [v0.2+] Optymalizator vs FIFO — ZAMROŻONA definicja (v0.3): stan i zegar z chwili zrzutu seeda,
 * niezależnie od zegara serwera i zmian z demo. Ten sam wynik co fixtures i skrypt Agenta 3.
 */
export const GET = route(async (req) => {
  await requireUser(req, ["OPERATOR", "MUNICIPAL"]);
  return json(await benchmark(parseQuery(req, BenchmarkQuery)));
});
