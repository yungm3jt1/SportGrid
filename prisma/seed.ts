/**
 * npm run db:seed — wypełnia bazę deterministycznym zbiorem demo (dane SYNTETYCZNE).
 * Data kotwicy: SEED_DEMO_DATE (YYYY-MM-DD) albo dzisiaj (Europe/Warsaw).
 * Tokeny urządzeń HTTP_POLL zapisywane do .secrets/device-tokens.json (poza gitem).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { DEMO_IDS } from "../lib/contracts/ids";
import { generateDataset } from "../server/seed/generate";
import { writeDataset } from "../server/seed/write";
import { resolveAnchorDate } from "../server/seed/anchor";

async function main() {
  const prisma = new PrismaClient();
  const anchorDate = resolveAnchorDate();
  const t0 = Date.now();
  const ds = generateDataset({ seed: DEMO_IDS.seed, anchorDate });
  const tokens = await writeDataset(prisma, ds);
  await prisma.$disconnect();

  // SEED_TOKENS_FILE: osobny plik dla izolowanych baz (E2E, fixtures) — nie nadpisuje tokenów bazy dev
  const tokensFile = path.resolve(process.cwd(), process.env.SEED_TOKENS_FILE ?? ".secrets/device-tokens.json");
  mkdirSync(path.dirname(tokensFile), { recursive: true });
  writeFileSync(tokensFile, JSON.stringify(tokens, null, 2) + "\n", { mode: 0o600 });

  console.log(`SPORTGRID seed OK (dane SYNTETYCZNE) — seed=${DEMO_IDS.seed}, kotwica=${anchorDate}, ${Date.now() - t0} ms`);
  console.table(ds.meta.summary);
  console.log(`Tokeny urządzeń HTTP_POLL zapisane w ${path.relative(process.cwd(), tokensFile)} (${Object.keys(tokens).length} szt., nie commitować).`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
