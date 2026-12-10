/**
 * SCENARIUSZ ILUSTRACYJNY — dlaczego przydział globalny może wygrać z FIFO (krok po kroku).
 *   node scripts/illustrative.ts [--json]
 * Oddzielny od benchmarku. Wyniki obu metod LICZONE przez algorytm na tym wejściu (nie wpisane).
 */
import { recommend, recommendFifo } from '../src/index.ts';
import { ILLUSTRATIVE_INPUT, ILLUSTRATIVE_LABEL, ILLUSTRATIVE_REQUESTS } from '../fixtures/illustrative.ts';

const opt = recommend(ILLUSTRATIVE_INPUT);
const fifo = recommendFifo(ILLUSTRATIVE_INPUT);
const label = new Map(ILLUSTRATIVE_REQUESTS.map((r) => [r.id, r.label]));
const hhmm = (iso: string) => new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const describe = (a: { resourceId: string; startAt: string; endAt: string } | undefined) => (a ? `${a.resourceId} ${hhmm(a.startAt)}–${hhmm(a.endAt)}` : '—');

const rows = ILLUSTRATIVE_REQUESTS.map((r) => {
  const f = fifo.assignments.find((a) => a.requestId === r.id);
  const o = opt.assignments.find((a) => a.requestId === r.id);
  return {
    requestId: r.id,
    label: r.label,
    fifo: f ? describe(f) : `NIE (${fifo.unassigned.find((u) => u.requestId === r.id)!.reason})`,
    fifoWhy: f ? '' : fifo.unassigned.find((u) => u.requestId === r.id)!.message ?? '',
    optimizer: o ? describe(o) : `NIE (${opt.unassigned.find((u) => u.requestId === r.id)!.reason})`,
    optimizerWhy: o ? o.reason : opt.unassigned.find((u) => u.requestId === r.id)!.message ?? '',
  };
});

const summary = {
  label: ILLUSTRATIVE_LABEL,
  fifo: { assignedRequests: fifo.assignments.length, totalRequests: ILLUSTRATIVE_REQUESTS.length },
  optimizer: { assignedRequests: opt.metrics.assignedRequests, totalRequests: opt.metrics.totalRequests, provenOptimal: opt.metrics.provenOptimal },
  mechanisms: [
    'Wybór zasobu: FIFO daje elastycznej siatkówce jedyny slot 90 min (hall-01), którego potrzebuje liga futsalu; alokacja przenosi siatkówkę do hall-02.',
    'Przesunięcie w czasie: elastyczne grupy (siatkówka, piłka nożna, klub pływacki) dostają późniejsze sloty, zwalniając 17:00 dla grup o sztywnej godzinie.',
    'Współdzielona pojemność: 16 os. klubu o 17:00 blokuje dwie mniejsze grupy (12 + 10 = 22 ≤ 24); alokacja przesuwa klub na 18:00.',
    'Twarde ograniczenia bez wyjątków: grupa 30 os. nie mieści się nigdzie — żadna metoda jej nie obsłuży (bez dzielenia grup).',
  ],
  rows,
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  console.log(`\n${ILLUSTRATIVE_LABEL}\n`);
  console.log(`FIFO: ${summary.fifo.assignedRequests}/${summary.fifo.totalRequests} grup   |   Alokacja globalna: ${summary.optimizer.assignedRequests}/${summary.optimizer.totalRequests} grup${summary.optimizer.provenOptimal ? ' (optimum udowodnione)' : ''}\n`);
  console.log('Kolejność = kolejność zgłoszeń (FIFO obsługuje w tej kolejności, zawsze najwcześniejszy wolny termin):');
  for (const r of rows) {
    console.log(`  ${r.requestId}  ${r.label}`);
    console.log(`       FIFO:     ${r.fifo}${r.fifoWhy ? `  ← ${r.fifoWhy}` : ''}`);
    console.log(`       Alokacja: ${r.optimizer}`);
  }
  console.log('\nMechanizmy:');
  for (const m of summary.mechanisms) console.log(`  - ${m}`);
  console.log('\nTo nie jest wynik benchmarku. Wynik na zbiorze seeda: npm run benchmark:seed\n');
}
