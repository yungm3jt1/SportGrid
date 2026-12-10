/** Scenariusz ilustracyjny: wyniki liczone, opis mechanizmów zgodny z faktycznym wynikiem, oddzielny od benchmarku. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recommend, recommendFifo } from '../src/index.ts';
import { ILLUSTRATIVE_INPUT, ILLUSTRATIVE_LABEL } from '../fixtures/illustrative.ts';
import { assertValid, oracle } from './helpers.ts';

const opt = recommend(ILLUSTRATIVE_INPUT);
const fifo = recommendFifo(ILLUSTRATIVE_INPUT);
const o = (id: string) => opt.assignments.find((a) => a.requestId === id);
const f = (id: string) => fifo.assignments.find((a) => a.requestId === id);
const fu = (id: string) => fifo.unassigned.find((u) => u.requestId === id);

describe('scenariusz ilustracyjny (skonstruowany)', () => {
  it('jest jawnie oznaczony jako ilustracja, nie pomiar', () => {
    assert.match(ILLUSTRATIVE_LABEL, /ILUSTRACYJNY.*skonstruowany.*nie jest pomiarem/);
  });

  it('wyniki obu metod są poprawne, a alokacja = wyczerpująca wyrocznia', () => {
    assertValid(ILLUSTRATIVE_INPUT, opt);
    assert.deepEqual({ count: opt.metrics.assignedRequests, score: opt.metrics.totalScore }, oracle(ILLUSTRATIVE_INPUT));
    assert.equal(opt.metrics.provenOptimal, true);
    assert.ok(opt.metrics.assignedRequests > fifo.assignments.length);
  });

  it('opisane mechanizmy odpowiadają faktycznym przydziałom', () => {
    // wybór zasobu: siatkówka w FIFO zajmuje jedyny slot 90 min ligi; w alokacji — hall-02
    assert.equal(f('il-01')!.resourceId, 'hall-01-main');
    assert.match(fu('il-02')!.message!, /il-01/);
    assert.equal(o('il-01')!.resourceId, 'hall-02-main');
    assert.equal(o('il-02')!.resourceId, 'hall-01-main');
    // współdzielona pojemność basenu
    assert.match(fu('il-05')!.message!, /il-04/);
    assert.match(fu('il-06')!.message!, /il-04/);
    assert.equal(o('il-05')!.startAt, o('il-06')!.startAt);
    assert.notEqual(o('il-04')!.startAt, o('il-05')!.startAt);
    // przesunięcie w czasie na boisku
    assert.match(fu('il-08')!.message!, /il-07/);
    assert.ok(Date.parse(o('il-07')!.startAt) > Date.parse(o('il-08')!.startAt));
    // twarde ograniczenie: nikt nie obsłuży grupy 30 os.
    assert.equal(fu('il-09')!.reason, 'CAPACITY');
    assert.equal(opt.unassigned.find((u) => u.requestId === 'il-09')!.reason, 'CAPACITY');
    // komunikat FIFO nie przypisuje FIFO planowania
    assert.match(fu('il-02')!.message!, /FIFO, bez planowania/);
  });

  it('nie jest częścią zamrożonego zbioru benchmarku', () => {
    const frozen = JSON.parse(readFileSync(new URL('../../../lib/contracts/fixtures/optimizer-input.json', import.meta.url), 'utf8')).input;
    const ids = new Set(frozen.requests.map((r: { id: string }) => r.id));
    assert.ok(ILLUSTRATIVE_INPUT.requests.every((r) => !ids.has(r.id)));
  });
});
