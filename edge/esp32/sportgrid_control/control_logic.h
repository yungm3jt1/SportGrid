// SPORTGRID CONTROL — czysta logika firmware (bez sieci i bez API Arduino), żeby dało się ją
// przetestować na płytce (logic_test) i przeczytać bez kontekstu sprzętowego.
// Uwaga: niskie napięcie wyłącznie (LED + SG90 z 5 V USB). Nigdy sieć 230 V.
#pragma once
#include <stdint.h>
#include <string.h>

namespace sgc {

// ---------- dozwolone piny per układ ----------
// Dlaczego lista dozwolonych, a nie zabronionych: pin spoza listy może być pinem flash/PSRAM/USB
// i jego przestawienie zawiesza płytkę. Backend odrzuca 6..11, firmware sprawdza swój układ.
enum class Chip : uint8_t { ESP32, ESP32S3, ESP32C3, OTHER };

inline bool gpioAllowed(Chip chip, int gpio) {
  switch (chip) {
    case Chip::ESP32: {
      static const int ok[] = {2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33};
      for (int g : ok)
        if (g == gpio) return true;
      return false;
    }
    case Chip::ESP32S3:
      // 19/20 = natywne USB, 22..37 nie istnieją lub są flash/PSRAM (OPI)
      return (gpio >= 1 && gpio <= 18) || gpio == 21 || (gpio >= 38 && gpio <= 48);
    case Chip::ESP32C3:
      // 2/8/9 = piny strapping, 18/19 = USB (poza zakresem 0..10)
      return gpio >= 0 && gpio <= 10 && gpio != 2 && gpio != 8 && gpio != 9;
    default:
      return false;
  }
}

/** Czujnik weryfikujący (INPUT_PULLUP) — na ESP32 dopuszczamy też piny tylko-wejściowe 34..39. */
inline bool sensorGpioAllowed(Chip chip, int gpio) {
  if (chip == Chip::ESP32 && gpio >= 34 && gpio <= 39) return false;  // 34..39 nie mają pull-upu — czujnik by „pływał”
  return gpioAllowed(chip, gpio);
}

// ---------- serwo SG90 przez LEDC ----------
// 50 Hz, 14 bitów: okres 20 000 µs = 16 383 jednostki. SG90: 500 µs = 0°, 2400 µs = 180°.
constexpr uint32_t SERVO_FREQ_HZ = 50;
constexpr uint8_t SERVO_RES_BITS = 14;
constexpr uint32_t SERVO_DUTY_MAX = (1u << SERVO_RES_BITS) - 1;  // 16383

inline int clampDeg(int deg) { return deg < 0 ? 0 : (deg > 180 ? 180 : deg); }

inline uint32_t servoPulseUs(int deg) { return 500u + (uint32_t)clampDeg(deg) * 1900u / 180u; }

inline uint32_t servoDuty(int deg) { return (uint32_t)((uint64_t)servoPulseUs(deg) * SERVO_DUTY_MAX / 20000u); }

// ---------- czas ISO 8601 UTC → ms od epoki ----------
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

/** Tylko "YYYY-MM-DDTHH:MM:SS(.mmm)Z" — każdy inny format = false (komenda zostanie odrzucona, bezpiecznie). */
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

// ---------- werdykt TTL ----------
// TTL liczony WYŁĄCZNIE zegarem serwera (expiresAt − serverNow z tej samej odpowiedzi),
// bo ESP32 nie ma RTC ani NTP — zegar płytki nie ma znaczenia.
enum class Ttl : uint8_t { OK, TOO_SHORT, TOO_LONG, BAD_TIMESTAMP };

constexpr int64_t TTL_MIN_MS = 500;    // nie zaczynamy wykonania tuż przed wygaśnięciem
constexpr int64_t TTL_MAX_MS = 60000;  // dłuższy TTL = błąd serwera lub powtórka starej komendy

inline Ttl ttlVerdict(const char* expiresAt, const char* serverNow, int64_t& remainingMs) {
  int64_t exp = 0, now = 0;
  if (!parseIsoUtcMs(expiresAt, exp) || !parseIsoUtcMs(serverNow, now)) return Ttl::BAD_TIMESTAMP;
  remainingMs = exp - now;
  if (remainingMs < TTL_MIN_MS) return Ttl::TOO_SHORT;
  if (remainingMs > TTL_MAX_MS) return Ttl::TOO_LONG;
  return Ttl::OK;
}

// ---------- walidacja ID i klucza ----------
/** ID komendy trafia do ścieżki URL i do NVS — tylko [A-Za-z0-9_-], 1..64 znaki. */
inline bool validCommandId(const char* id) {
  if (!id) return false;
  size_t n = strlen(id);
  if (n == 0 || n > 64) return false;
  for (size_t i = 0; i < n; i++) {
    char c = id[i];
    if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_')) return false;
  }
  return true;
}

/** Klucz wyjścia jak w backendzie: ^[a-z][a-z0-9_]{1,23}$ */
inline bool validOutputKey(const char* k) {
  if (!k) return false;
  size_t n = strlen(k);
  if (n < 2 || n > 24 || !(k[0] >= 'a' && k[0] <= 'z')) return false;
  for (size_t i = 1; i < n; i++) {
    char c = k[i];
    if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_')) return false;
  }
  return true;
}

// ---------- pierścień deduplikacji (w RAM; firmware lustrzanie zapisuje go w NVS) ----------
// Dlaczego: serwer dostarcza tę samą komendę ponownie, dopóki nie dostanie ACK. Jeśli ACK zginął,
// powtórne wykonanie serwa = drugie otwarcie zamka. Pierścień gwarantuje „najwyżej raz” per ID.
constexpr int RING_SIZE = 16;
constexpr int ID_LEN = 65;

struct Ring {
  char ids[RING_SIZE][ID_LEN];
  int next;
  void clear() {
    memset(ids, 0, sizeof(ids));
    next = 0;
  }
  int find(const char* id) const {
    for (int i = 0; i < RING_SIZE; i++)
      if (ids[i][0] && strcmp(ids[i], id) == 0) return i;
    return -1;
  }
  /** Zwraca indeks slotu, do którego zapisano ID (najstarszy jest nadpisywany). */
  int add(const char* id) {
    int idx = next % RING_SIZE;
    strncpy(ids[idx], id, ID_LEN - 1);
    ids[idx][ID_LEN - 1] = '\0';
    next = (idx + 1) % RING_SIZE;
    return idx;
  }
};

// ---------- backoff odpytywania ----------
inline uint32_t nextBackoff(uint32_t currentMs, bool ok, uint32_t baseMs, uint32_t maxMs) {
  if (ok) return baseMs;
  uint32_t n = currentMs < baseMs ? baseMs : currentMs * 2;
  return n > maxMs ? maxMs : n;
}

/** Odporne na przepełnienie millis() (co ~49 dni). */
inline bool elapsed(uint32_t nowMs, uint32_t sinceMs, uint32_t intervalMs) { return (uint32_t)(nowMs - sinceMs) >= intervalMs; }

}  // namespace sgc
