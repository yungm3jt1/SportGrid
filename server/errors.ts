import { ERROR_CODES, type ErrorCode } from "@/lib/contracts/api";

export class AppError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.status = ERROR_CODES[code];
  }
}

export const err = {
  validation: (message = "Nieprawidłowe dane wejściowe", details?: Record<string, unknown>) =>
    new AppError("VALIDATION", message, details),
  badRequest: (message: string) => new AppError("BAD_REQUEST", message),
  unauthenticated: () => new AppError("UNAUTHENTICATED", "Wymagane zalogowanie"),
  forbidden: (message = "Brak uprawnień") => new AppError("FORBIDDEN", message),
  notFound: (what = "Zasób") => new AppError("NOT_FOUND", `${what} nie istnieje`),
};
