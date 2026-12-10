/**
 * Typed client `/api/v1` dla UI. Jedyny transport: rzeczywisty backend (Agent 2).
 * Dane demo pochodzą z jednego, deterministycznego seeda PostgreSQL — UI nie ma własnego zbioru danych.
 */
import { createApi, type SportGridApi } from "./http-transport";

export type { SportGridApi } from "./http-transport";
export type * from "./types";
export { ApiError, isApiError, userMessage } from "./errors";
export * from "./format";

let instance: SportGridApi | undefined;

export function getApi(): SportGridApi {
  instance ??= createApi(process.env.NEXT_PUBLIC_API_BASE ?? "/api/v1");
  return instance;
}

/** Klucz idempotencji per akcja użytkownika (nie per renderowanie). */
export function newRequestId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
