import { BenchmarkQuery } from "@/lib/contracts/api";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseQuery, route } from "@/server/http";
import { benchmark } from "@/server/services/optimizer";

export const dynamic = "force-dynamic";

/** [v0.2+] Optymalizator vs FIFO na identycznych danych (domyślnie cały zbiór 90+14 dni). Liczone na żywo. */
export const GET = route(async (req) => {
  await requireUser(req, ["OPERATOR", "MUNICIPAL"]);
  return json(await benchmark(parseQuery(req, BenchmarkQuery), now()));
});
