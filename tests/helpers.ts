/**
 * Pomocniki testów integracyjnych: seed bazy testowej, kontrolowany zegar, wywołania prawdziwych handlerów tras.
 */
import { prisma } from "@/server/db";
import { setTestNow } from "@/server/clock";
import { resetRateLimits } from "@/server/auth";
import { generateDataset } from "@/server/seed/generate";
import { writeDataset } from "@/server/seed/write";
import { warsawToUtc, addDays } from "@/server/time";
import { DEMO_IDS } from "@/lib/contracts/ids";

/** Poniedziałek — stała data kotwicy testów */
export const ANCHOR = "2026-12-14";
export const DEVICE_TOKENS = {
  "dev-hall-01-entrance": "test-token-hall-01-entrance-0123456789abcdef",
  "dev-pool-01-counter": "test-token-pool-01-counter-0123456789abcdef",
};

export async function seedTestDb(anchorDate: string = ANCHOR): Promise<void> {
  resetRateLimits();
  const ds = generateDataset({ seed: DEMO_IDS.seed, anchorDate });
  await writeDataset(prisma, ds, { deviceTokens: DEVICE_TOKENS });
  setClock(anchorDate, "10:00");
}

/** Ustawia zegar serwera. Czyści cache sesji (sesje mają TTL liczony względem zegara). */
export function setClock(date: string, time: string): Date {
  const d = warsawToUtc(date, time);
  setTestNow(d);
  tokens.clear();
  return d;
}

export function setClockAt(d: Date | string): Date {
  const t = new Date(d);
  setTestNow(t);
  tokens.clear();
  return t;
}

export function day(offset: number): string {
  return addDays(ANCHOR, offset);
}

export const tokens = new Map<string, string>();

/** Loguje konto demo przez prawdziwy endpoint i zapamiętuje token sesji. */
export async function login(userId: string): Promise<string> {
  const cached = tokens.get(userId);
  if (cached) return cached;
  const { POST } = await import("@/app/api/v1/auth/demo-login/route");
  const res = await POST(new Request("http://test/api/v1/auth/demo-login", { method: "POST", body: JSON.stringify({ userId }) }), { params: Promise.resolve({}) });
  if (res.status !== 200) throw new Error(`login ${userId} failed: ${res.status}`);
  const body = (await res.json()) as { token: string };
  tokens.set(userId, body.token);
  return body.token;
}

export function clearTokens() {
  tokens.clear();
}

type Handler<P> = (req: Request, ctx: { params: Promise<P> }) => Promise<Response>;

export async function call<P = Record<string, string>>(
  handler: Handler<P>,
  opts: {
    method?: string;
    path?: string;
    query?: Record<string, string | number | undefined>;
    body?: unknown;
    as?: string;
    bearer?: string;
    headers?: Record<string, string>;
    params?: P;
  } = {},
): Promise<{ status: number; body: any; headers: Headers }> {
  const url = new URL(`http://test${opts.path ?? "/api/v1/x"}`);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
  const headers: Record<string, string> = { "content-type": "application/json", ...(opts.headers ?? {}) };
  const token = opts.bearer ?? (opts.as ? await login(opts.as) : undefined);
  if (token) headers.authorization = `Bearer ${token}`;
  const req = new Request(url, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const res = await handler(req, { params: Promise.resolve((opts.params ?? {}) as P) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
}

/**
 * Pierwszy wolny slot obiektu od danego dnia i godziny lokalnej (przez /availability).
 * Gdy dzień jest wypełniony przez seed, szuka w kolejnych dniach (do końca 14-dniowego horyzontu).
 */
export async function freeSlot(facilityId: string, date: string, fromTime = "00:00", partySize = 1, resourceId?: string) {
  const { GET } = await import("@/app/api/v1/availability/route");
  const last = addDays(ANCHOR, 14);
  for (let d = date; d < last; d = addDays(d, 1)) {
    const r = await call(GET, {
      query: {
        facilityId,
        from: warsawToUtc(d, d === date ? fromTime : "00:00").toISOString(),
        to: warsawToUtc(addDays(d, 1), "00:00").toISOString(),
        partySize,
      },
    });
    if (r.status !== 200) throw new Error(`availability ${r.status} ${JSON.stringify(r.body)}`);
    const slot = (r.body.items as any[]).find((s) => !resourceId || s.resourceId === resourceId);
    if (slot) return slot as { resourceId: string; startAt: string; endAt: string; remainingCapacity: number; priceGrosze: number };
  }
  throw new Error(`brak wolnego slotu ${facilityId} od ${date} ${fromTime}`);
}
