// SPORTGRID SmartGate — czysta logika decyzji (bez zależności od Arduino), 1:1 z packages/device-sim/src/device.ts.
// PROTOTYP DEMONSTRACYJNY — nie jest certyfikowanym systemem kontroli dostępu.
#pragma once
#include <stdint.h>
#include <string.h>
#include <stdlib.h>

namespace gate {

// ---------- czas: ISO 8601 UTC ("YYYY-MM-DDTHH:MM:SS(.mmm)Z") -> ms od epoki ----------
inline int64_t daysFromCivil(int64_t y, unsigned m, unsigned d) {
  y -= m <= 2;
  const int64_t era = (y >= 0 ? y : y - 399) / 400;
  const unsigned yoe = static_cast<unsigned>(y - era * 400);
  const unsigned doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
  const unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  return era * 146097 + static_cast<int64_t>(doe) - 719468;
}

inline bool parseNum(const char* s, int n, int& out) {
  out = 0;
  for (int i = 0; i < n; i++) {
    if (s[i] < '0' || s[i] > '9') return false;
    out = out * 10 + (s[i] - '0');
  }
  return true;
}

/** Zwraca false dla każdego formatu innego niż UTC z 'Z' (bezpiecznie: komenda zostanie odrzucona). */
inline bool parseIsoUtcMs(const char* s, int64_t& outMs) {
  if (!s || strlen(s) < 20) return false;
  int Y, M, D, h, m, sec, ms = 0;
  if (!parseNum(s, 4, Y) || s[4] != '-' || !parseNum(s + 5, 2, M) || s[7] != '-' || !parseNum(s + 8, 2, D) || s[10] != 'T' ||
      !parseNum(s + 11, 2, h) || s[13] != ':' || !parseNum(s + 14, 2, m) || s[16] != ':' || !parseNum(s + 17, 2, sec))
    return false;
  const char* p = s + 19;
  if (*p == '.') {
    p++;
    int digits = 0;
    while (*p >= '0' && *p <= '9') {
      if (digits < 3) ms = ms * 10 + (*p - '0');
      digits++;
      p++;
    }
    if (digits == 0) return false;
    for (int i = digits; i < 3; i++) ms *= 10;
  }
  if (*p != 'Z' || p[1] != '\0') return false;
  if (M < 1 || M > 12 || D < 1 || D > 31 || h > 23 || m > 59 || sec > 60) return false;
  outMs = ((daysFromCivil(Y, M, D) * 24 + h) * 60 + m) * 60000LL + sec * 1000LL + ms;
  return true;
}

// ---------- minimalny, ścisły odczyt płaskiego JSON z backendu ----------
/** Kopiuje wartość pola tekstowego "key":"value" z [begin,end). Odrzuca escape'y i zbyt długie wartości. */
inline bool jsonString(const char* begin, const char* end, const char* key, char* out, size_t outLen) {
  char pat[40];
  size_t kl = strlen(key);
  if (kl + 3 > sizeof(pat)) return false;
  pat[0] = '"';
  memcpy(pat + 1, key, kl);
  pat[kl + 1] = '"';
  pat[kl + 2] = '\0';
  for (const char* p = begin; p && p < end; p++) {
    p = strstr(p, pat);
    if (!p || p >= end) return false;
    const char* q = p + kl + 2;
    while (q < end && (*q == ' ' || *q == '\n' || *q == '\r' || *q == '\t')) q++;
    if (q >= end || *q != ':') continue;  // to był napis-wartość, nie klucz
    q++;
    while (q < end && (*q == ' ' || *q == '\n' || *q == '\r' || *q == '\t')) q++;
    if (q >= end || *q != '"') return false;
    q++;
    size_t n = 0;
    while (q < end && *q != '"') {
      if (*q == '\\' || n + 1 >= outLen) return false;
      out[n++] = *q++;
    }
    if (q >= end) return false;
    out[n] = '\0';
    return true;
  }
  return false;
}

/** Zwraca zakres obiektu "key":{...} (bez zagnieżdżeń w napisach). isNull=true dla "key":null. */
inline bool jsonObject(const char* body, const char* key, const char*& objBegin, const char*& objEnd, bool& isNull) {
  char pat[40];
  size_t kl = strlen(key);
  if (kl + 3 > sizeof(pat)) return false;
  pat[0] = '"';
  memcpy(pat + 1, key, kl);
  pat[kl + 1] = '"';
  pat[kl + 2] = '\0';
  const char* p = strstr(body, pat);
  if (!p) return false;
  p += kl + 2;
  while (*p == ' ' || *p == ':' || *p == '\n' || *p == '\r' || *p == '\t') p++;
  if (strncmp(p, "null", 4) == 0) {
    isNull = true;
    return true;
  }
  if (*p != '{') return false;
  isNull = false;
  int depth = 0;
  bool inStr = false;
  for (const char* q = p; *q; q++) {
    if (inStr) {
      if (*q == '\\') return false;
      if (*q == '"') inStr = false;
      continue;
    }
    if (*q == '"') inStr = true;
    else if (*q == '{') depth++;
    else if (*q == '}' && --depth == 0) {
      objBegin = p;
      objEnd = q + 1;
      return true;
    }
  }
  return false;
}

/** ID komendy trafia do ścieżki URL — tylko [A-Za-z0-9_-], 1..64 znaki. */
inline bool validCommandId(const char* id) {
  size_t n = strlen(id);
  if (n == 0 || n > 64) return false;
  for (size_t i = 0; i < n; i++) {
    char c = id[i];
    if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_')) return false;
  }
  return true;
}

// ---------- decyzja o wykonaniu komendy ----------
enum class Verdict { EXECUTE, EXPIRED, TTL_TOO_LONG, UNSUPPORTED_COMMAND, INVALID_TIMESTAMP };

inline const char* verdictReason(Verdict v) {
  switch (v) {
    case Verdict::EXPIRED: return "EXPIRED";
    case Verdict::TTL_TOO_LONG: return "TTL_TOO_LONG";
    case Verdict::UNSUPPORTED_COMMAND: return "UNSUPPORTED_COMMAND";
    case Verdict::INVALID_TIMESTAMP: return "INVALID_TIMESTAMP";
    default: return "";
  }
}

/**
 * Ważność wg zegara SERWERA: ttl = expiresAt − serverNow (zegar urządzenia nie ma znaczenia).
 * Zwraca też lokalny deadline (millis) liczony od WYSŁANIA zapytania — pesymistycznie wobec opóźnień sieci.
 */
inline Verdict evaluate(const char* type, const char* expiresAt, const char* serverNow, uint32_t requestSentMs, uint32_t maxTtlMs,
                        uint32_t& deadlineMs) {
  if (strcmp(type, "UNLOCK") != 0) return Verdict::UNSUPPORTED_COMMAND;
  int64_t exp, now;
  if (!parseIsoUtcMs(expiresAt, exp) || !parseIsoUtcMs(serverNow, now)) return Verdict::INVALID_TIMESTAMP;
  int64_t ttl = exp - now;
  if (ttl <= 0) return Verdict::EXPIRED;
  if (ttl > static_cast<int64_t>(maxTtlMs)) return Verdict::TTL_TOO_LONG;
  deadlineMs = requestSentMs + static_cast<uint32_t>(ttl);
  return Verdict::EXECUTE;
}

/** Czy zdążymy przed deadline z marginesem (odporne na przepełnienie millis()). */
inline bool beforeDeadline(uint32_t nowMs, uint32_t deadlineMs, uint32_t safetyMs) {
  return static_cast<int32_t>(deadlineMs - (nowMs + safetyMs)) > 0;
}

}  // namespace gate
