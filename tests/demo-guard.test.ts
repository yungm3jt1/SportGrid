/**
 * Tryb demo nie może przypadkowo działać w produkcji:
 *  - NODE_ENV=production + DEMO_MODE=true bez DEMO_DEPLOYMENT_ACK -> logowanie demo i zegar demo wyłączone,
 *  - z ACK działa tylko na bazie z markerem syntetycznego seeda (SeedInfo),
 *  - deweloperskie sekrety z .env.example odrzucane w produkcji poza potwierdzonym demo.
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { clockMode, setTestNow } from "@/server/clock";
import { config, DEMO_DEPLOYMENT_ACK } from "@/server/config";
import * as demoLogin from "@/app/api/v1/auth/demo-login/route";
import * as demoAccounts from "@/app/api/v1/auth/demo-accounts/route";
import { call, seedTestDb } from "./helpers";

const env = process.env as Record<string, string | undefined>;
const saved = { NODE_ENV: env.NODE_ENV, DEMO_MODE: env.DEMO_MODE, ACK: env.DEMO_DEPLOYMENT_ACK, CLOCK: env.DEMO_CLOCK_START, HMAC: env.TICKET_HMAC_SECRET };

beforeAll(async () => {
  await seedTestDb();
});
afterEach(() => {
  env.NODE_ENV = saved.NODE_ENV;
  env.DEMO_MODE = saved.DEMO_MODE;
  env.DEMO_DEPLOYMENT_ACK = saved.ACK;
  env.DEMO_CLOCK_START = saved.CLOCK;
  env.TICKET_HMAC_SECRET = saved.HMAC;
});

const login = () => call(demoLogin.POST, { body: { userId: "operator-01" } });

describe("blokada trybu demo w produkcji", () => {
  it("produkcja + DEMO_MODE=true bez ACK: demo-login i lista kont -> 404, zegar demo ignorowany", async () => {
    env.NODE_ENV = "production";
    env.DEMO_MODE = "true";
    delete env.DEMO_DEPLOYMENT_ACK;
    env.DEMO_CLOCK_START = "2026-12-15T17:25:00.000Z";
    expect(config.demoMode).toBe(false);
    expect((await login()).status).toBe(404);
    expect((await call(demoAccounts.GET)).status).toBe(404);
    setTestNow(null);
    try {
      expect(clockMode()).toBe("REAL");
    } finally {
      setTestNow(new Date());
    }
  });

  it("produkcja + ACK (lokalne demo na danych syntetycznych): demo-login działa", async () => {
    env.NODE_ENV = "production";
    env.DEMO_MODE = "true";
    env.DEMO_DEPLOYMENT_ACK = DEMO_DEPLOYMENT_ACK;
    expect((await login()).status).toBe(200);
  });

  it("baza bez markera syntetycznego seeda: demo-login -> 404 nawet z DEMO_MODE", async () => {
    env.DEMO_MODE = "true";
    const info = await prisma.seedInfo.findUniqueOrThrow({ where: { id: 1 } });
    await prisma.seedInfo.delete({ where: { id: 1 } });
    try {
      expect((await login()).status).toBe(404);
    } finally {
      await prisma.seedInfo.create({ data: { ...info, summary: info.summary as object } });
    }
    expect((await login()).status).toBe(200);
  });

  it("produkcja bez demo: sekret z .env.example odrzucony", () => {
    env.NODE_ENV = "production";
    env.DEMO_MODE = "false";
    env.TICKET_HMAC_SECRET = "dev-only-change-me-dev-only-change-me-0000";
    expect(() => config.ticketHmacSecret).toThrow(/deweloperską/);
    env.TICKET_HMAC_SECRET = "a-real-production-secret-value-123456";
    expect(config.ticketHmacSecret).toBe("a-real-production-secret-value-123456");
  });
});
