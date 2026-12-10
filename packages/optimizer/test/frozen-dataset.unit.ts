/**
 * Zamrożony zbiór seeda (lib/contracts/fixtures/optimizer-input.json, eksport Agenta 2).
 * Sprawdzamy WŁASNOŚCI (identyczne warunki, rezerwowalność, optymalność), nie wpisujemy wyników na sztywno.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { runBenchmark } from '../src/benchmark.ts';
import type { OptimizerInput } from '../src/types.ts';

const file = new URL('../../../lib/contracts/fixtures/optimizer-input.json', import.meta.url);

describe('zamrożony zbiór seeda', { skip: !existsSync(file) && 'brak eksportu seeda' }, () => {
  const input = (JSON.parse(readFileSync(file, 'utf8')) as { input: OptimizerInput }).input;
  const rep = runBenchmark(input, 'frozen', () => 0);

  it('obie metody: identyczne zbiory kandydatów, pełne (bez odcięć), tryb EXACT_SLOTS', () => {
    assert.equal(rep.conditions.slotMode, 'EXACT_SLOTS');
    assert.equal(rep.conditions.candidateSetsIdentical, true);
    assert.equal(rep.conditions.truncatedRequests, 0);
    assert.equal(rep.optimizer.totalRequests, rep.fifo.totalRequests);
  });

  it('każdy przydział obu metod jest dokładnie slotem z wejścia (rezerwowalny)', () => {
    const keys = new Set(input.slots.map((s) => `${s.resourceId}|${Date.parse(s.startAt)}|${Date.parse(s.endAt)}`));
    for (const a of [...rep.assignments!.optimizer, ...rep.assignments!.fifo]) {
      assert.ok(keys.has(`${a.resourceId}|${Date.parse(a.startAt)}|${Date.parse(a.endAt)}`), a.requestId);
    }
  });

  it('alokacja nie gorsza od FIFO; optimum udowodnione w każdej partycji', () => {
    assert.ok(rep.optimizer.assignedRequests >= rep.fifo.assignedRequests);
    assert.equal(rep.optimizer.provenOptimalPartitions, rep.partitions);
  });

  it('obie definicje osobo-minut są raportowane; slot ≥ żądany czas gry', () => {
    for (const side of [rep.optimizer, rep.fifo]) assert.ok(side.bookedSlotPersonMinutes >= side.assignedPersonMinutes);
  });
});
