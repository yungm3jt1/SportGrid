import { DemoLoginBody } from "@/lib/contracts/api";
import { createSession, sessionCookieHeader } from "@/server/auth";
import { config } from "@/server/config";
import { prisma } from "@/server/db";
import { err } from "@/server/errors";
import { json, parseBody, route } from "@/server/http";
import { toUser } from "@/server/mappers";

export const dynamic = "force-dynamic";

/**
 * [v0.2+] Logowanie demo jednym kliknięciem (tylko DEMO_MODE=true). Rola pochodzi z bazy, nie z żądania.
 * Zwraca też token sesji dla klientów API/E2E (Authorization: Bearer).
 */
export const POST = route(async (req) => {
  if (!config.demoMode) throw err.notFound("Endpoint");
  // drugi poziom: tylko na bazie z markerem syntetycznego seeda (prawdziwa baza go nie ma)
  if (!(await prisma.seedInfo.findUnique({ where: { id: 1 } }))) throw err.notFound("Endpoint");
  const body = await parseBody(req, DemoLoginBody);
  const user = await prisma.user.findUnique({ where: { id: body.userId } });
  if (!user) throw err.notFound("Konto demo");
  const { token, expiresAt } = await createSession(user.id);
  return json(
    { user: toUser(user), token, expiresAt: expiresAt.toISOString() },
    { headers: { "Set-Cookie": sessionCookieHeader(token, expiresAt) } },
  );
});
