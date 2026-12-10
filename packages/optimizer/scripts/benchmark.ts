/**
 * Benchmark alokacja vs FIFO — identyczne wejście, liczone przy każdym uruchomieniu (nic nie jest wpisane na sztywno).
 *   node scripts/benchmark.ts --input ../../lib/contracts/fixtures/optimizer-input.json   # eksport seeda (Agent 2)
 *   node scripts/benchmark.ts --synthetic [--days 14] [--seed 20261210]                  # zapasowy generator
 *   [--mode EXACT_SLOTS|WINDOWS]  [--compare-windows]  [--json]  [--out report.json]
 * --compare-windows: dodatkowo tryb WINDOWS (siatka 15 min) i ile jego przydziałów NIE jest slotem rezerwowalnym.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { runBenchmark, type BenchmarkReport } from '../src/benchmark.ts';
import { generateSynthetic, SYNTHETIC_SEED } from '../fixtures/synthetic.ts';
import type { OptimizerInput } from '../src/types.ts';

const argv = process.argv.slice(2);
const arg = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

let input: OptimizerInput;
let source: string;
/** SHA-256 pliku wejściowego — dowód, że obie strony liczą na identycznym, zamrożonym zbiorze. */
let inputSha256: string | null = null;
const file = arg('--input');
if (file) {
  const bytes = readFileSync(file);
  inputSha256 = createHash('sha256').update(bytes).digest('hex');
  const raw = JSON.parse(bytes.toString('utf8')) as OptimizerInput | { input: OptimizerInput; seed?: number; anchorDate?: string; dataSource?: string };
  if ('input' in raw) {
    input = raw.input;
    source = `eksport seeda (${raw.dataSource ?? '?'}, seed ${raw.seed ?? '?'}, kotwica ${raw.anchorDate ?? '?'}): ${file}`;
  } else {
    input = raw;
    source = `eksport: ${file}`;
  }
} else {
  const seed = Number(arg('--seed') ?? SYNTHETIC_SEED);
  const days = Number(arg('--days') ?? 14);
  input = generateSynthetic({ seed, days });
  source = `generator zapasowy packages/optimizer/fixtures/synthetic.ts (seed ${seed}, ${days} dni)`;
}
const mode = (arg('--mode') ?? 'EXACT_SLOTS') as 'EXACT_SLOTS' | 'WINDOWS';
input = { ...input, options: { ...input.options, slotMode: mode } };

const rep = runBenchmark(input, source);

/** Ile przydziałów nie odpowiada dokładnie slotowi z wejścia (= odrzuciłby je POST /bookings/hold). */
function notBookable(r: BenchmarkReport, inp: OptimizerInput) {
  const keys = new Set(inp.slots.map((s) => `${s.resourceId}|${Date.parse(s.startAt)}|${Date.parse(s.endAt)}`));
  const count = (list: { resourceId: string; startAt: string; endAt: string }[] = []) => list.filter((a) => !keys.has(`${a.resourceId}|${Date.parse(a.startAt)}|${Date.parse(a.endAt)}`)).length;
  return { optimizer: count(r.assignments?.optimizer), fifo: count(r.assignments?.fifo) };
}
const extra: Record<string, unknown> = { inputSha256, notBookable: notBookable(rep, input) };
if (argv.includes('--compare-windows') && mode === 'EXACT_SLOTS') {
  const winInput = { ...input, options: { ...input.options, slotMode: 'WINDOWS' as const } };
  const win = runBenchmark(winInput, source);
  extra.windowsComparison = {
    optimizerAssigned: win.optimizer.assignedRequests,
    fifoAssigned: win.fifo.assignedRequests,
    notBookable: notBookable(win, winInput),
  };
}

const out = arg('--out');
const { assignments: _a, ...summary } = rep;
if (out) writeFileSync(out, JSON.stringify({ ...rep, ...extra }, null, 2));
if (argv.includes('--json')) {
  console.log(JSON.stringify({ ...summary, ...extra }, null, 2));
} else {
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const row = (k: string, a: string | number, b: string | number) => console.log(`  ${k.padEnd(36)} ${String(a).padStart(10)} ${String(b).padStart(10)}`);
  const o = rep.optimizer;
  const f = rep.fifo;
  const c = rep.conditions;
  console.log(`\n${rep.label}\nŹródło: ${rep.dataSource}${inputSha256 ? `\nSHA-256 wejścia: ${inputSha256}` : ''}\nOkres: ${rep.period.from} → ${rep.period.to}, partycje (dni): ${rep.partitions}`);
  console.log(`Warunki: tryb ${c.slotMode}, ${input.requests.length} żądań, ${input.slots.length} slotów, ${input.resources.length} zasobów; ` +
    `${c.eligibleRequests} żądań z ≥1 kandydatem, ${c.candidatePairs} par żądanie×slot; identyczne zbiory kandydatów: ${c.candidateSetsIdentical ? 'TAK' : 'NIE'}; odcięte: ${c.truncatedRequests}\n`);
  row('', 'ALOKACJA', 'FIFO');
  row('Obsłużone żądania', `${o.assignedRequests}/${o.totalRequests}`, `${f.assignedRequests}/${f.totalRequests}`);
  row('Obsłużeni uczestnicy (osoby)', o.servedPersons, f.servedPersons);
  row('Osobo-minuty (żądany czas gry)', o.assignedPersonMinutes, f.assignedPersonMinutes);
  row('Osobo-minuty (długość slotu)', o.bookedSlotPersonMinutes, f.bookedSlotPersonMinutes);
  row('Trafienia w preferowany obiekt', o.preferredFacilityHits, f.preferredFacilityHits);
  row('Wykorzystanie wolnych slotów (EXCL)', pct(o.utilizationExclusive), pct(f.utilizationExclusive));
  row('Wykorzystanie miejsc (CAPACITY)', pct(o.utilizationCapacity), pct(f.utilizationCapacity));
  row('Czas obliczeń [ms]', o.runtimeMs, f.runtimeMs);
  row('Przydziały nierezerwowalne', (extra.notBookable as any).optimizer, (extra.notBookable as any).fifo);
  console.log(`\n  Różnica: ${sign(rep.delta.assignedRequests)} żądań, ${sign(rep.delta.servedPersons)} osób, ${sign(rep.delta.assignedPersonMinutes)} osobo-min gry (${sign(rep.delta.bookedSlotPersonMinutes)} osobo-min slotów)`);
  console.log(`  Optymalność: udowodnione optimum w ${o.provenOptimalPartitions}/${rep.partitions} partycjach (dniach)`);
  console.log(`  Nieobsłużone (alokacja): ${JSON.stringify(o.unassignedByReason)}`);
  console.log(`  Nieobsłużone (FIFO):     ${JSON.stringify(f.unassignedByReason)}`);
  if (extra.windowsComparison) console.log(`  Porównanie: tryb WINDOWS (siatka 15 min) → ${JSON.stringify(extra.windowsComparison)}`);
  console.log('\n  Założenia:');
  for (const a of rep.assumptions) console.log(`  - ${a}`);
}

function sign(x: number) {
  return `${x >= 0 ? '+' : ''}${x}`;
}
