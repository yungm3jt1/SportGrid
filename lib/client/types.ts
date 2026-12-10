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

/** [v0.3] Wejścia endpointów konfiguracji (z typów Zod kontraktu — tylko typy, bez kodu Zod w bundlu). */
type ZIn<S> = import("zod").input<S>;
type Api = typeof import("@/lib/contracts/api");
export interface AdminInput {
  school: ZIn<Api["CreateSchoolBody"]>;
  facility: ZIn<Api["CreateFacilityBody"]>;
  facilityUpdate: ZIn<Api["UpdateFacilityBody"]>;
  zone: ZIn<Api["ZoneInput"]>;
  resource: ZIn<Api["CreateResourceBody"]>;
  openingHours: ZIn<Api["OpeningHoursBody"]>;
  device: ZIn<Api["CreateDeviceBody"]>;
}
