/**
 * Typy UI = typy kontraktu (`lib/contracts`, właściciel: Agent 2). Wyłącznie `export type`,
 * żeby do bundla przeglądarki nie trafiały schematy Zod.
 */
export type * from "@/lib/contracts/domain";
export type * from "@/lib/contracts/api";
export type {
  RecommendResponse,
  BenchmarkResponse,
  AlignmentStats,
  OptimizerAssignment,
  OptimizerUnassigned,
  OptimizerMetrics,
  BenchmarkReport,
} from "@/lib/contracts/optimizer";

/** Odpowiedź POST /auth/demo-login */
export interface DemoLoginResponse {
  user: import("@/lib/contracts/domain").User;
  token: string;
  expiresAt: string;
}
