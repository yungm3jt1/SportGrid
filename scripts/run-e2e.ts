/**
 * npm run test:e2e — Playwright (Agent 1, katalog e2e/) w PEŁNEJ izolacji od bazy i serwera dev:
 *   baza `sportgrid_e2e` (migracje + świeży seed 2026-12-11), osobny plik tokenów urządzeń,
 *   osobny katalog builda `.next-e2e`, produkcyjny `next start` na porcie 3200, zegar demo scenariusza B.
 * Nie dotyka bazy dev (`sportgrid`), `.next` ani serwera na :3000 — można uruchamiać obok `next dev`.
 *
 * Opcje env: E2E_PORT (3200), E2E_CLOCK (2026-12-15T17:25:00.000Z), E2E_SKIP_BUILD=1, argumenty -> playwright.
 * Jednorazowo: npm --prefix e2e ci && npx --prefix e2e playwright install chromium
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { config as loadEnv } from "../tests/load-env";

loadEnv();
const port = Number(process.env.E2E_PORT ?? 3200);
const base = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "";
if (!/localhost|127\.0\.0\.1/.test(base)) {
  console.error("Odmowa: E2E tylko na lokalnej bazie.");
  process.exit(2);
}
const e2eDb = base.replace(/\/([A-Za-z0-9_]+)(\?|$)/, "/sportgrid_e2e$2");
const env: NodeJS.ProcessEnv = {
  ...process.env,
  DATABASE_URL: e2eDb,
  SEED_DEMO_DATE: "2026-12-11",
  SEED_TOKENS_FILE: ".secrets/device-tokens.e2e.json",
  NEXT_DIST_DIR: ".next-e2e",
  DEMO_MODE: "true",
  // build produkcyjny: tryb demo wymaga jawnego potwierdzenia (dane syntetyczne, lokalnie)
  DEMO_DEPLOYMENT_ACK: "synthetic-local-demo",
  // scenariusz B: aktywna rezerwacja konta demo (sala SP 104, 15.12 18:30) — test otwarcia wejścia
  DEMO_CLOCK_START: process.env.E2E_CLOCK ?? "2026-12-15T17:25:00.000Z",
  NODE_ENV: "production",
};

function run(label: string, cmd: string) {
  console.log(`\n=== ${label} ===`);
  const r = spawnSync(cmd, { stdio: "inherit", env, shell: true });
  if (r.status !== 0) {
    console.error(`Krok „${label}” nie powiódł się (kod ${r.status}).`);
    process.exit(r.status ?? 1);
  }
}

if (!existsSync(path.resolve("e2e/node_modules/@playwright/test"))) {
  console.error("Brak zależności e2e. Jednorazowo: npm --prefix e2e ci && npx --prefix e2e playwright install chromium");
  process.exit(2);
}

run("Migracje (sportgrid_e2e)", "npx prisma migrate deploy");
run("Seed (dane SYNTETYCZNE, kotwica 2026-12-11)", "npx tsx prisma/seed.ts");
if (!process.env.E2E_SKIP_BUILD) run("Build (.next-e2e)", "npx next build");

console.log(`\n=== Serwer E2E :${port} (zegar ${env.DEMO_CLOCK_START}) ===`);
const server = spawn(process.execPath, [path.resolve("node_modules/next/dist/bin/next"), "start", "-p", String(port)], { env, stdio: ["ignore", "pipe", "inherit"] });
server.stdout?.on("data", () => {});

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://localhost:${port}/api/v1/meta`);
      if (r.ok) return (await r.json()) as { clockMode: string; serverNow: string; anchorDate: string };
    } catch {
      /* jeszcze nie */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("Serwer E2E nie wystartował w 120 s");
}

async function main() {
let code = 1;
try {
  const meta = await waitReady();
  console.log(`meta: clockMode=${meta.clockMode} serverNow=${meta.serverNow} anchor=${meta.anchorDate}`);
  const args = process.argv.slice(2).join(" ");
  const r = spawnSync(`npx playwright test ${args}`, {
    cwd: path.resolve("e2e"),
    stdio: "inherit",
    env: { ...process.env, E2E_BASE_URL: `http://localhost:${port}` },
    shell: true,
  });
  code = r.status ?? 1;
} catch (e) {
  console.error(e);
} finally {
  server.kill();
}
process.exit(code);
}
void main();
