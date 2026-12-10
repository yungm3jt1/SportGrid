// DEMO: logowanie numerem telefonu + kodem SMS — usunie je endpoint OTP (np. POST /api/v1/auth/otp/send i /verify); dziś kończymy na POST /auth/demo-login.

/** Konto mieszkańca z seeda, na które "logujemy" po wpisaniu dowolnego kodu. */
export const DEMO_RESIDENT_ID = "res-001";

export const PHONE_DIGITS = 9;
export const CODE_DIGITS = 4;
export const BLIK_DIGITS = 6;

/** Czasy z prototypu (ms): "Wysyłamy kod" i "Sprawdzamy kod". */
export const SEND_CODE_MS = 800;
export const VERIFY_CODE_MS = 900;

/** Numer w profilu, gdy sesja istnieje, a numeru nie znamy (np. zalogowano z innej strony). */
export const DEMO_FALLBACK_PHONE = "600100200";

const KEY = "sg-demo-phone";

/** Zostawia same cyfry i przycina do `max` — ten sam filtr co `digits()` w prototypie. */
export function onlyDigits(raw: string, max: number): string {
  return raw.replace(/\D/g, "").slice(0, max);
}

/** sessionStorage, bo numer ma żyć tyle co karta (jak sesja demo), a nie wiecznie. */
export function readDemoPhone(): string | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function saveDemoPhone(phone: string | null): void {
  try {
    if (typeof window === "undefined") return;
    if (phone) window.sessionStorage.setItem(KEY, phone);
    else window.sessionStorage.removeItem(KEY);
  } catch {
    /* tryb prywatny / zablokowany storage — numer po prostu nie przetrwa odświeżenia */
  }
}

/** "600100200" → "+48 600 100 200" (regex z prototypu). */
export function prettyPhone(phone: string): string {
  return "+48 " + phone.replace(/(\d{3})(?=\d)/g, "$1 ");
}
