/**
 * Typy optymalizatora. Źródło prawdy wejścia/wyjścia algorytmu: packages/optimizer (Agent 3).
 * Tutaj re-eksport + kształty odpowiedzi endpointów backendu.
 *
 * Gwarancja backendu: każde Assignment zwrócone przez /optimizer/recommend odpowiada DOKŁADNIE
 * jednemu slotowi z /availability (startAt/endAt), więc można je bez zmian przekazać do POST /bookings/hold.
 * Rekomendacje są read-only — zatwierdzenie zawsze przez hold (ponowna kontrola + blokada).
 */
export type {
  OptimizerInput,
  OptimizerResource,
  OptimizerResult,
  AvailabilitySlot,
  StaffWindow,
  Assignment as OptimizerAssignment,
  Unassigned as OptimizerUnassigned,
  Metrics as OptimizerMetrics,
} from "@sportgrid/optimizer";
export type { BenchmarkReport } from "@sportgrid/optimizer/benchmark";

import type { OptimizerResult } from "@sportgrid/optimizer";
import type { BenchmarkReport } from "@sportgrid/optimizer/benchmark";

/** Wynik POST /optimizer/recommend (kontrakt v1 + addytywne pola). */
export type RecommendResponse = OptimizerResult & {
  /** [v0.2+] ile przydziałów algorytmu odrzucono, bo nie pokrywały się z jednym slotem rezerwacyjnym */
  alignment: AlignmentStats;
  /**
   * [v0.2+] Wynik FIFO na IDENTYCZNYM wejściu, wyrównany do slotów tak samo jak wynik główny.
   * Tylko do porównania w UI (harmonogram „przed/po”) — nie służy do rezerwacji.
   */
  baseline: Pick<OptimizerResult, "assignments" | "unassigned">;
};

export interface ValidatedSide {
  assignedRequests: number;
  /** partySize × ŻĄDANY czas gry (nie długość slotu) — ta sama definicja co packages/optimizer */
  assignedPersonMinutes: number;
  /** liczba obsłużonych uczestników (suma partySize) */
  servedPersons: number;
  alignment: AlignmentStats;
}

export interface AlignmentStats {
  rawAssigned: number;
  bookableAssigned: number;
  droppedNotOnGrid: number;
  droppedSlotCollision: number;
  droppedGroupsOnly: number;
}

/** [v0.2+] GET /optimizer/benchmark */
export interface BenchmarkResponse {
  dataSource: "SYNTHETIC_DEMO";
  disclaimer: string;
  /** [v0.3] zamrożona definicja — wynik nie zależy od zegara serwera ani zmian po chwili zrzutu */
  definition: {
    version: "v0.3";
    clock: "SEED_SNAPSHOT";
    snapshotAt: string;
    requestStatuses: ("OPEN" | "UNFULFILLED")[];
    openRequests: number;
    unfulfilledRequests: number;
    slotMode: "EXACT_SLOTS";
    personMinutes: string;
    finalMetrics: "validated";
  };
  params: {
    seed: number | null;
    anchorDate: string | null;
    from: string;
    to: string;
    totalRequests: number;
    totalSlots: number;
    totalResources: number;
  };
  /**
   * Raport packages/optimizer (runBenchmark): optymalizator per dzień vs FIFO, te same dane i ograniczenia.
   * Uwaga: benchmark liczy przedziałowo (siatka 15 min algorytmu); wyrównanie do slotów rezerwacyjnych
   * stosujemy tylko w /optimizer/recommend, skąd powstają rezerwacje.
   */
  report: BenchmarkReport;
  /**
   * Metryki KOŃCOWE: tylko przydziały zweryfikowane przez backend jako rezerwowalne
   * (cały wolny slot z /availability, bez kolizji, z regułą „tylko grupy”). Te liczby pokazujemy w UI/speech.
   */
  validated: {
    optimizer: ValidatedSide;
    fifo: ValidatedSide;
    delta: { assignedRequests: number; assignedPersonMinutes: number };
  };
  runtimeMs: number;
}
