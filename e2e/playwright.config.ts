import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
/**
 * Artefakty POZA repozytorium: `next dev` obserwuje katalog projektu, a zapis zrzutów/trace w repo
 * powodował ciągłe przebudowy i przeładowania stron w trakcie testów.
 */
const ARTIFACTS = process.env.E2E_ARTIFACTS ?? path.join(os.tmpdir(), "sportgrid-e2e");

/**
 * E2E na RZECZYWISTYM backendzie (Next.js + PostgreSQL z seedem). Bez mocków.
 * Przed uruchomieniem: w katalogu głównym `npm run setup` (baza + seed).
 * Jeden worker (wspólna baza demo + ograniczona pamięć) — testy sekwencyjnie.
 */
export default defineConfig({
  testDir: "./tests",
  outputDir: path.join(ARTIFACTS, "results"),
  globalSetup: "./global-setup.ts",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: path.join(ARTIFACTS, "report") }]],
  use: {
    baseURL: BASE_URL,
    locale: "pl-PL",
    timezoneId: "Europe/Warsaw",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    navigationTimeout: 45_000,
    // SW (tylko build produkcyjny) przechwytywałby żądania obok page.route — testy zawsze bez niego.
    serviceWorkers: "block",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 } } },
    { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 820, height: 1180 }, hasTouch: true }, grep: /@responsive/ },
    { name: "mobile", use: { ...devices["Desktop Chrome"], viewport: { width: 375, height: 780 }, hasTouch: true }, grep: /@responsive|@mobile/ },
  ],
  webServer: {
    command: `npx next dev -p ${new URL(BASE_URL).port || 3000}`,
    cwd: "..",
    url: `${BASE_URL}/api/v1/meta`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
