import type { FullConfig } from "@playwright/test";

/**
 * Rozgrzewka `next dev`: pierwsza kompilacja trasy potrafi trwać kilkanaście sekund i zjadać timeout testu.
 * Odpytujemy strony i API raz przed testami (bez logowania — strony renderują się po stronie klienta).
 */
const PAGES = ["/", "/app", "/app/bookings", "/school", "/school/report", "/operator", "/operator/allocation", "/operator/schedule", "/operator/devices", "/operator/report", "/operator/facilities", "/operator/facilities/new", "/operator/facilities/pilot", "/operator/facilities/globus", "/operator/devices/OSW-HG-01", "/operator/automations", "/operator/automations/new", "/operator/alerts", "/operator/optimization", "/operator/finance", "/operator/occupancy", "/operator/incidents", "/operator/maintenance", "/operator/integrations", "/operator/users", "/operator/settings", "/municipal", "/municipal/benchmark"];
const API = ["/api/v1/meta", "/api/v1/facilities", "/api/v1/schools", "/api/v1/auth/demo-accounts"];

export default async function globalSetup(config: FullConfig) {
  const base = config.projects[0].use.baseURL!;
  for (const p of [...API, ...PAGES]) {
    const t0 = Date.now();
    try {
      const res = await fetch(base + p, { signal: AbortSignal.timeout(120_000) });
      await res.text();
      process.stdout.write(`warm-up ${p} ${res.status} ${Date.now() - t0} ms\n`);
    } catch (e) {
      process.stdout.write(`warm-up ${p} FAILED ${(e as Error).message}\n`);
    }
  }
}
