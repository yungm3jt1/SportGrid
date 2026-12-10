/**
 * Testy integracyjne symulatora SmartGate z PRAWDZIWYM backendem (PostgreSQL, handlery tras) — Agent 3.
 * Używa konfiguracji i setupu z korzenia repo (migracje, aliasy, helpers) bez ich modyfikowania.
 *
 * Własna baza `sportgrid_test_optimizer` (ten sam kontener), żeby re-seed nie kolidował z równoległym
 * `npm test` backendu na `sportgrid_test`. Jednorazowo:
 *   docker compose exec db createdb -U sportgrid sportgrid_test_optimizer
 * Uruchomienie (z korzenia repo): npm run test:integration -w @sportgrid/device-sim
 * Nadpisanie: OPTIMIZER_TEST_DATABASE_URL=...
 */
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import root from '../../vitest.config';

const repo = path.resolve(__dirname, '../..');

function isolatedTestDbUrl(): string {
  if (process.env.OPTIMIZER_TEST_DATABASE_URL) return process.env.OPTIMIZER_TEST_DATABASE_URL;
  const envFile = path.join(repo, '.env');
  const fromEnv = existsSync(envFile) ? /^\s*TEST_DATABASE_URL\s*=\s*"?([^"\r\n]+)"?/m.exec(readFileSync(envFile, 'utf8'))?.[1] : undefined;
  const base = process.env.TEST_DATABASE_URL ?? fromEnv;
  if (!base) throw new Error('Brak TEST_DATABASE_URL (.env) — patrz .env.example');
  return base.replace(/\/(\w*test\w*)(\?|$)/, '/sportgrid_test_optimizer$2');
}

// setup-env/global-setup z korzenia nie nadpisują już ustawionych zmiennych.
process.env.TEST_DATABASE_URL = isolatedTestDbUrl();

export default defineConfig({
  ...root,
  root: repo,
  test: {
    ...root.test,
    include: ['packages/device-sim/integration/**/*.itest.ts'],
  },
});
