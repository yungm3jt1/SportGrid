import { execSync } from "node:child_process";
import { config as loadEnv } from "./load-env";

/** Raz przed testami: migracje na bazie testowej (prawdziwy PostgreSQL, nie mock ORM). */
export default function setup() {
  loadEnv();
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !/test/.test(url)) throw new Error("TEST_DATABASE_URL musi wskazywać bazę testową");
  execSync("npx prisma migrate deploy", {
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: url },
  });
}
