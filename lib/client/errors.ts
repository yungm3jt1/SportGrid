/** Błąd API w formacie kontraktu `{ error: { code, message, details? } }`. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** 409 SCHEDULE_CONFLICT na /schedule/blocks — ID kolidujących rezerwacji (tylko dla uprawnionych). */
  get conflictingBookingIds(): string[] {
    const v = this.details?.conflictingBookingIds;
    return Array.isArray(v) ? v.map(String) : [];
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

const FALLBACK: Record<number, string> = {
  0: "Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.",
  400: "Nieprawidłowe żądanie.",
  401: "Sesja wygasła — zaloguj się ponownie.",
  403: "Nie masz uprawnień do tej operacji.",
  404: "Nie znaleziono zasobu.",
  409: "Termin jest już zajęty.",
  410: "Czas na tę operację minął.",
  413: "Plik jest za duży (maks. 5 MB).",
  422: "Sprawdź wprowadzone dane.",
  429: "Zbyt wiele prób. Odczekaj chwilę.",
  503: "Usługa lub urządzenie jest chwilowo niedostępne.",
};

/** Komunikat dla użytkownika — zawsze po polsku; preferujemy komunikat serwera. */
export function userMessage(e: unknown): string {
  if (!isApiError(e)) return "Coś poszło nie tak. Spróbuj ponownie.";
  return e.message || FALLBACK[e.status] || "Coś poszło nie tak. Spróbuj ponownie.";
}
