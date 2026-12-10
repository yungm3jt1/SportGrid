/**
 * Punkt integracji z packages/optimizer (Agent 3). Backend NIE implementuje algorytmu —
 * importuje źródło pakietu (alias @sportgrid/optimizer -> packages/optimizer/src, bez potrzeby builda dist/).
 */
import { recommend, recommendFifo } from "@sportgrid/optimizer";
import { runBenchmark } from "@sportgrid/optimizer/benchmark";

export interface OptimizerProvider {
  recommend: typeof recommend;
  recommendFifo: typeof recommendFifo;
  runBenchmark: typeof runBenchmark;
}

const linked: OptimizerProvider = { recommend, recommendFifo, runBenchmark };

let override: OptimizerProvider | null = null;

/** Tylko testy: wstrzyknięcie implementacji. */
export function setOptimizerProviderForTests(p: OptimizerProvider | null): void {
  override = p;
}

export function getOptimizerProvider(): OptimizerProvider {
  return override ?? linked;
}
