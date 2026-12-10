/**
 * Uruchomienie: node scripts/demo.ts [nazwa-fixture] [--json]
 * Wypisuje wynik optymalizatora vs FIFO na danych DEMO (wyniki faktycznie obliczone).
 */
import { FIXTURES } from '../fixtures/index.ts';
import { aggregateUnmetDemand, computeUtilization, recommend, recommendFifo } from '../src/index.ts';

const args = process.argv.slice(2);
const json = args.includes('--json');
const name = args.find((a) => !a.startsWith('--'));
const list = name ? FIXTURES.filter((f) => f.name === name) : FIXTURES;
if (list.length === 0) {
  console.error(`Nieznany fixture. Dostępne: ${FIXTURES.map((f) => f.name).join(', ')}`);
  process.exit(1);
}

for (const f of list) {
  const result = recommend(f.input);
  const fifo = recommendFifo(f.input);
  if (json) {
    console.log(JSON.stringify({ fixture: f.name, result, fifo }, null, 2));
    continue;
  }
  const m = result.metrics;
  console.log(`\n=== ${f.name} [DANE DEMO] ===\n${f.description}`);
  console.log(
    `Alokacja: ${m.assignedRequests}/${m.totalRequests} grup, ${m.assignedPersonMinutes} osobo-min | ` +
      `FIFO: ${m.baselineAssignedRequests}/${m.totalRequests}, ${m.baselineAssignedPersonMinutes} osobo-min | ` +
      `${m.searchMode}${m.provenOptimal ? ' (optimum udowodnione)' : ''}, węzły ${m.nodesExplored}, ${m.runtimeMs} ms`,
  );
  for (const a of result.assignments) console.log(`  ✔ ${a.requestId} → ${a.resourceId} [score ${a.score}] ${a.reason}`);
  for (const u of result.unassigned) console.log(`  ✘ ${u.requestId}: ${u.reason} — ${u.message}`);
  const fifoLost = fifo.unassigned.filter((u) => !result.unassigned.some((x) => x.requestId === u.requestId));
  for (const u of fifoLost) console.log(`  (FIFO odrzuciłby ${u.requestId}: ${u.reason})`);
  const util = computeUtilization(f.input, result.assignments);
  console.log(
    `  Wykorzystanie wolnego czasu (symulacja): EXCLUSIVE ${(util.exclusive.ratio * 100).toFixed(1)}%, ` +
      `CAPACITY ${(util.capacity.ratio * 100).toFixed(1)}%`,
  );
  const unmet = aggregateUnmetDemand(f.input, result);
  if (unmet.length) console.log('  Niezaspokojony popyt:', unmet.map((r) => `${r.sport}@${r.hourLocal}:00/${r.facilityId}=${r.persons}os.`).join(', '));
}
