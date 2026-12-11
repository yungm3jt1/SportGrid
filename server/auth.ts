/**
 * Uwierzytelnianie.
 * - Użytkownicy: sesja serwerowa (cookie httpOnly `sg_session` lub `Authorization: Bearer <token>`).
 *   Rola i zakres ZAWSZE z bazy — nigdy z query/body/nagłówków UI.
 * - Urządzenia: osobny token per urządzenie (w bazie tylko sha256), ograniczony do swojego deviceId.
 */
import { isDemoModeEnabled } from "./config";
import type { Device, User } from "@prisma/client";
import type { Role } from "@/lib/contracts/domain";
import { prisma } from "./db";
import { now } from "./clock";
import { config } from "./config";
import { newToken, safeEqualHex, sha256Hex } from "./crypto";
import { AppError, err } from "./errors";

export const SESSION_COOKIE = "sg_session";

function bearer(req: Request): string | null {
  const h = req.headers.get("authorization");
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1].trim() : null;
}

function cookie(req: Request, name: string): string | null {
  const raw = req.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = newToken();
  const expiresAt = new Date(now().getTime() + config.sessionTtlHours * 3600_000);
  await prisma.session.create({ data: { tokenHash: sha256Hex(token), userId, expiresAt } });
  return { token, expiresAt };
}

export async function destroySession(req: Request): Promise<void> {
  const token = cookie(req, SESSION_COOKIE) ?? bearer(req);
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256Hex(token) } });
}

export async function optionalUser(req: Request): Promise<User | null> {
  const token = cookie(req, SESSION_COOKIE) ?? bearer(req);
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256Hex(token) },
    include: { user: true },
  });
  if (!session || session.expiresAt <= now()) return null;
  return session.user;
}

export async function requireUser(req: Request, roles?: readonly Role[]): Promise<User> {
  const user = await optionalUser(req);
  if (!user) throw err.unauthenticated();
  if (roles && !roles.includes(user.role)) throw err.forbidden();
  return user;
}

export function sessionCookieHeader(token: string, expiresAt: Date): string {
  // Lokalne demo (DEMO_MODE + DEMO_DEPLOYMENT_ACK) chodzi po HTTP w sieci LAN (telefon → laptop) — ciasteczko
  // z flagą Secure byłoby tam odrzucone i każde żądanie kończyłoby się „Wymagane logowanie”.
  const secure = process.env.NODE_ENV === "production" && !isDemoModeEnabled() ? "; Secure" : "";
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Expires=${expiresAt.toUTCString()}${secure}`;
}

export function clearSessionCookieHeader(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

/** Urządzenie: token musi należeć DOKŁADNIE do urządzenia z URL. */
export async function requireDevice(req: Request, deviceId: string): Promise<Device> {
  const token = bearer(req);
  if (!token) throw err.unauthenticated();
  const hash = sha256Hex(token);
  const device = await prisma.device.findUnique({ where: { tokenHash: hash } });
  // porównanie w stałym czasie (obrona w głąb — lookup po indeksie i tak jest po hashu, nie po tokenie)
  if (!device || !device.tokenHash || !safeEqualHex(hash, device.tokenHash)) throw err.unauthenticated();
  if (device.id !== deviceId) throw err.forbidden("Token urządzenia nie pasuje do deviceId");
  // limit per urządzenie: ESP32 odpytuje co 1 s + heartbeat co 5 s (~72/min) — 600/min zostawia zapas na retry
  rateLimit(`device:${device.id}`, 600, 60_000);
  return device;
}

// ---- Prosty limiter (in-memory, per proces) — wystarczający dla demo jednego węzła ----

const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number): void {
  const t = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= t) {
    buckets.set(key, { count: 1, resetAt: t + windowMs });
    return;
  }
  b.count += 1;
  if (b.count > limit) {
    throw new AppError("RATE_LIMITED", "Zbyt wiele prób — spróbuj za chwilę", {
      retryAfterMs: b.resetAt - t,
    });
  }
}

export function resetRateLimits(): void {
  buckets.clear();
}
