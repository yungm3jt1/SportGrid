import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { config as loadEnv } from "./load-env";

/**
 * Raz przed testami: migracje na bazie testowej (prawdziwy PostgreSQL, nie mock ORM).
 * Blokada doradcza na czas całego przebiegu: równoległe `npm test` (np. kilku agentów w jednym
 * repo) czekają w kolejce zamiast nadpisywać sobie wspólną bazę testową.
 */
export default async function setup() {
  loadEnv();
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !/test/.test(url)) throw new Error("TEST_DATABASE_URL musi wskazywać bazę testową");
  execSync("npx prisma migrate deploy", { stdio: "pipe", env: { ...process.env, DATABASE_URL: url } });

  const lockClient = new PrismaClient({ datasources: { db: { url } } });
  const t0 = Date.now();
  await lockClient.$executeRawUnsafe("SELECT pg_advisory_lock(20261211)");
  const waited = Date.now() - t0;
  if (waited > 1000) console.log(`[tests] czekano ${Math.round(waited / 1000)} s na zwolnienie bazy testowej przez inny przebieg`);

  return async () => {
    await lockClient.$executeRawUnsafe("SELECT pg_advisory_unlock(20261211)");
    await lockClient.$disconnect();
  };
}
