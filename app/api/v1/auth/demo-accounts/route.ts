import { config } from "@/server/config";
import { prisma } from "@/server/db";
import { err } from "@/server/errors";
import { json, route } from "@/server/http";
import { toUser } from "@/server/mappers";

export const dynamic = "force-dynamic";

const DEMO_ACCOUNT_IDS = [
  "res-001",
  "res-002",
  "school-01-admin",
  "school-03-admin",
  "school-04-admin",
  "operator-01",
  "municipal-01",
];

/** [v0.2+] Lista kont demo do ekranu wyboru roli (tylko DEMO_MODE). Bez maili i danych wrażliwych. */
export const GET = route(async () => {
  if (!config.demoMode) throw err.notFound("Endpoint");
  // drugi poziom: tylko na bazie z markerem syntetycznego seeda (prawdziwa baza go nie ma)
  if (!(await prisma.seedInfo.findUnique({ where: { id: 1 } }))) throw err.notFound("Endpoint");
  const users = await prisma.user.findMany({ where: { id: { in: DEMO_ACCOUNT_IDS } } });
  const order = new Map(DEMO_ACCOUNT_IDS.map((id, i) => [id, i]));
  return json({ items: users.sort((a, b) => order.get(a.id)! - order.get(b.id)!).map(toUser) });
});
