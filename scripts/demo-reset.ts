/**
 * npm run demo:reset — powtarzalny reset przed demo (tylko lokalna baza dev, NIE produkcja):
 *   1) migracje (idempotentne), 2) seed z datą kotwicy demo, 3) eksport JSON dla agentów, 4) ściągawka.
 * Data kotwicy: SEED_DEMO_DATE z env/.env, a gdy pusta — 2026-12-11 (dzień demo).
 * Działa na Windows/macOS/Linux (bez składni powłoki).
 */
import { spawnSync } from "node:child_process";
import { config as loadEnv } from "../tests/load-env";

loadEnv();
const anchor = process.env.SEED_DEMO_DATE?.trim() || "2026-12-11";
const url = process.env.DATABASE_URL ?? "";
if (!/localhost|127\.0\.0\.1/.test(url)) {
  console.error(`Odmowa: demo:reset działa tylko na lokalnej bazie (DATABASE_URL=${url.replace(/:[^:@/]+@/, ":***@")})`);
  process.exit(2);
}

const env = { ...process.env, SEED_DEMO_DATE: anchor };
const steps: [string, string[]][] = [
  ["Migracje", ["prisma", "migrate", "deploy"]],
  ["Seed (dane SYNTETYCZNE)", ["tsx", "prisma/seed.ts"]],
  ["Eksport JSON", ["tsx", "scripts/export-seed.ts"]],
  ["Ściągawka demo", ["tsx", "scripts/demo-info.ts"]],
];
for (const [label, args] of steps) {
  console.log(`\n=== ${label} ===`);
  // stałe argumenty (bez danych użytkownika) — jedna komenda dla zgodności z Windows
  const r = spawnSync(`npx ${args.join(" ")}`, { stdio: "inherit", env, shell: true });
  if (r.status !== 0) {
    console.error(`Krok „${label}” nie powiódł się (kod ${r.status}).`);
    process.exit(r.status ?? 1);
  }
}
console.log(`\nGotowe. Kotwica: ${anchor}. Zrestartuj serwer, jeśli zmieniasz DEMO_CLOCK_START.`);
