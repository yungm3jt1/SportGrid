import { clearSessionCookieHeader, destroySession } from "@/server/auth";
import { json, route } from "@/server/http";

export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  await destroySession(req);
  return json({ ok: true }, { headers: { "Set-Cookie": clearSessionCookieHeader() } });
});
