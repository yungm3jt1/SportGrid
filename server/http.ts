/**
 * Wspólna warstwa HTTP: jednolity format błędów, walidacja Zod, nagłówki danych demo.
 * Handlery tras są cienkie — logika w server/services/*.
 */
import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { Prisma } from "@prisma/client";
import { AppError, err } from "./errors";

const BASE_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store",
  // Wszystkie dane w tej instancji są syntetyczne — UI ma je oznaczać jako demo.
  "X-Data-Source": "SYNTHETIC_DEMO",
};

export function json<T>(body: T, init?: { status?: number; headers?: Record<string, string> }) {
  return NextResponse.json(body, {
    status: init?.status ?? 200,
    headers: { ...BASE_HEADERS, ...(init?.headers ?? {}) },
  });
}

export function errorResponse(e: unknown) {
  if (e instanceof AppError) {
    return json(
      { error: { code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) } },
      { status: e.status },
    );
  }
  if (e instanceof ZodError) {
    return json(
      {
        error: {
          code: "VALIDATION",
          message: "Nieprawidłowe dane wejściowe",
          details: { issues: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
        },
      },
      { status: 422 },
    );
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") {
    return json({ error: { code: "NOT_FOUND", message: "Zasób nie istnieje" } }, { status: 404 });
  }
  // Nie ujawniamy szczegółów; logujemy bez danych wrażliwych.
  console.error("[api] unhandled error:", e instanceof Error ? `${e.name}: ${e.message}` : e);
  return json({ error: { code: "INTERNAL", message: "Błąd serwera" } }, { status: 500 });
}

type RouteCtx<P> = { params: Promise<P> };

export function route<P = Record<string, string>>(
  handler: (req: Request, params: P) => Promise<Response>,
) {
  return async (req: Request, ctx: RouteCtx<P>) => {
    try {
      const params = ctx?.params ? await ctx.params : ({} as P);
      return await handler(req, params);
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function parseQuery<T>(req: Request, schema: ZodType<T>): T {
  const url = new URL(req.url);
  const obj: Record<string, string> = {};
  url.searchParams.forEach((v, k) => {
    if (v !== "") obj[k] = v;
  });
  return schema.parse(obj);
}

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    const text = await req.text();
    raw = text ? JSON.parse(text) : {};
  } catch {
    throw err.badRequest("Treść żądania nie jest poprawnym JSON");
  }
  return schema.parse(raw);
}
