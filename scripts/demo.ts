/**
 * npm run demo [-- A|B|D] [--sim] [--no-reset] [--skip-build] — jedna komenda: baza → migracje → reset seeda
 * → build produkcyjny (.next-demo) → `next start` na :3000 z zegarem scenariusza → kontrola /meta.
 *
 *   A (domyślnie)  2026-12-11 10:00 — rezerwacja, płatność, bilet, harmonogram szkoły, dopasowanie, konfiguracja
 *   B              2026-12-15 18:25 — aktywna rezerwacja res-001 (sala SP 104): otwarcie wejścia → ACK
 *   D              2026-12-16 16:55 — basen res-001: kołowrót w awarii → plan B
 *   --sim          zamek sali SP 104 obsługuje proces symulatora Agenta 3 (HTTP_POLL) zamiast mocka
 *
 * Tryb demo w buildzie produkcyjnym wymaga DEMO_DEPLOYMENT_ACK — ustawiany TYLKO tutaj (i w runnerze E2E).
 * Dane SYNTETYCZNE; tylko lokalna baza. Zatrzymanie: Ctrl+C.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import path from "node:path";
import { config as loadEnv } from "../tests/load-env";

loadEnv();
const argv = process.argv.slice(2);
const scenario = (argv.find((a) => /^[ABD]$/i.test(a)) ?? "A").toUpperCase() as "A" | "B" | "D";
const CLOCKS = { A: "2026-12-11T10:00:00+01:00", B: "2026-12-15T17:25:00.000Z", D: "2026-12-16T15:55:00.000Z" };
const port = Number(process.env.DEMO_PORT ?? 3000);
const sim = argv.includes("--sim");

if (!/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL ?? "")) {
  console.error("Odmowa: demo działa tylko na lokalnej bazie (DATABASE_URL).");
  process.exit(2);
}

type Env = Record<string, string | undefined>;
const env: Env = {
  ...process.env,
  SEED_DEMO_DATE: "2026-12-11",
  DEMO_MODE: "true",
  DEMO_DEPLOYMENT_ACK: "synthetic-local-demo",
  DEMO_CLOCK_START: process.env.DEMO_CLOCK_OVERRIDE ?? CLOCKS[scenario],
  NEXT_DIST_DIR: ".next-demo",
  ...(sim ? { SEED_HTTP_POLL_DEVICES: "dev-hall-02-entrance" } : {}),
};

function step(label: string, cmd: string, extraEnv: Env = {}) {
  console.log(`\n=== ${label} ===`);
  const r = spawnSync(cmd, { stdio: "inherit", env: { ...env, ...extraEnv } as NodeJS.ProcessEnv, shell: true });
  if (r.status !== 0) {
    console.error(`Krok „${label}” nie powiódł się (kod ${r.status}).`);
    process.exit(r.status ?? 1);
  }
}

step("Baza (docker compose, czekam na healthcheck)", "docker compose up -d --wait db");
step("Migracje", "npx prisma migrate deploy");
if (!argv.includes("--no-reset")) step("Reset danych demo (seed 20261211, kotwica 2026-12-11)", "npx tsx prisma/seed.ts");
if (!argv.includes("--skip-build")) step("Build produkcyjny (.next-demo)", "npx next build", { NODE_ENV: "production" });

const children: ChildProcess[] = [];
const stop = () => {
  for (const c of children) c.kill();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

console.log(`\n=== Serwer :${port} — scenariusz ${scenario}, zegar ${env.DEMO_CLOCK_START} ===`);
const server = spawn(process.execPath, [path.resolve("node_modules/next/dist/bin/next"), "start", "-p", String(port)], {
  env: { ...env, NODE_ENV: "production" } as NodeJS.ProcessEnv,
  stdio: ["ignore", "inherit", "inherit"],
});
children.push(server);
server.on("exit", (code) => {
  console.error(`Serwer zakończył działanie (kod ${code}).`);
  process.exit(code ?? 1);
});

async function main() {
  let meta: Record<string, unknown> | null = null;
  for (let i = 0; i < 90 && !meta; i++) {
    try {
      const r = await fetch(`http://localhost:${port}/api/v1/meta`);
      if (r.ok) meta = (await r.json()) as Record<string, unknown>;
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  if (!meta) {
    console.error("Serwer nie odpowiada na /api/v1/meta w 90 s.");
    stop();
    return;
  }
  const ok = meta.clockMode === "DEMO_OFFSET" && meta.clockBeforeSnapshot === false && meta.anchorDate === "2026-12-11";
  console.log(`\n/meta: clockMode=${meta.clockMode} serverNow=${meta.serverNow} anchorDate=${meta.anchorDate} clockBeforeSnapshot=${meta.clockBeforeSnapshot} -> ${ok ? "OK" : "SPRAWDŹ KONFIGURACJĘ"}`);
  if (sim) {
    console.log("\n=== Symulator SmartGate (Agent 3) dla dev-hall-02-entrance ===");
    const s = spawn(process.execPath, [path.resolve("node_modules/tsx/dist/cli.mjs"), "scripts/run-simulator.ts", "dev-hall-02-entrance"], {
      env: { ...process.env, SIM_API_BASE_URL: `http://localhost:${port}` },
      stdio: ["ignore", "inherit", "inherit"],
    });
    children.push(s);
  }
  console.log(`\nGotowe: http://localhost:${port}  (dane SYNTETYCZNE)`);
  console.log("Konta: res-001 (mieszkaniec), res-002 (lider grupy), school-04-admin (szkoła), operator-01, municipal-01");
  console.log("Reset w trakcie: Ctrl+C, potem ponownie `npm run demo -- <scenariusz> --skip-build`.");
}
void main();
