// Samotest czystej logiki SPORTGRID CONTROL na płytce (bez sieci; żaden pin nie jest sterowany).
// Wgraj, otwórz monitor 115200 — oczekiwane „ALL PASS”.
#include "../control_logic.h"

static int fails = 0, total = 0;
#define CHECK(cond)                                         \
  do {                                                      \
    total++;                                                \
    if (!(cond)) {                                          \
      fails++;                                              \
      Serial.printf("FAIL line %d: %s\n", __LINE__, #cond); \
    }                                                       \
  } while (0)

void runTests() {
  using namespace sgc;
  // dozwolone piny
  CHECK(gpioAllowed(Chip::ESP32, 4) && gpioAllowed(Chip::ESP32, 18));
  CHECK(!gpioAllowed(Chip::ESP32, 6) && !gpioAllowed(Chip::ESP32, 11) && !gpioAllowed(Chip::ESP32, 34));
  CHECK(gpioAllowed(Chip::ESP32S3, 4) && gpioAllowed(Chip::ESP32S3, 18) && !gpioAllowed(Chip::ESP32S3, 19) && !gpioAllowed(Chip::ESP32S3, 20));
  CHECK(gpioAllowed(Chip::ESP32C3, 4) && !gpioAllowed(Chip::ESP32C3, 18) && !gpioAllowed(Chip::ESP32C3, 9));
  // serwo: 0° = 500 µs, 90° = 1450 µs, 180° = 2400 µs; duty przy 14 bitach / 20 ms
  CHECK(servoPulseUs(0) == 500 && servoPulseUs(90) == 1450 && servoPulseUs(180) == 2400 && servoPulseUs(500) == 2400);
  CHECK(servoDuty(0) == 409 && servoDuty(90) == 1187 && servoDuty(180) == 1965);
  // TTL wg zegara serwera
  int64_t rem = 0;
  CHECK(ttlVerdict("2026-12-11T09:00:30.000Z", "2026-12-11T09:00:00.000Z", rem) == Ttl::OK && rem == 30000);
  CHECK(ttlVerdict("2026-12-11T09:00:00.300Z", "2026-12-11T09:00:00.000Z", rem) == Ttl::TOO_SHORT);
  CHECK(ttlVerdict("2026-12-11T09:02:00.000Z", "2026-12-11T09:00:00.000Z", rem) == Ttl::TOO_LONG);
  CHECK(ttlVerdict("2026-12-11T09:00:30+01:00", "2026-12-11T09:00:00.000Z", rem) == Ttl::BAD_TIMESTAMP);
  // walidacja ID i klucza
  CHECK(validCommandId("cmabc_12-3") && !validCommandId("a/b") && !validCommandId(""));
  CHECK(validOutputKey("led") && validOutputKey("servo_2") && !validOutputKey("Led") && !validOutputKey("l"));
  // pierścień deduplikacji
  Ring r;
  r.clear();
  int s = r.add("c1");
  CHECK(r.find("c1") == s && r.find("c2") == -1);
  for (int i = 0; i < RING_SIZE; i++) {
    char id[8];
    snprintf(id, sizeof(id), "x%d", i);
    r.add(id);
  }
  CHECK(r.find("c1") == -1 && r.find("x15") >= 0);  // najstarszy wypchnięty
  // backoff 1→2→4→8→10 s
  CHECK(nextBackoff(1000, false, 1000, 10000) == 2000 && nextBackoff(8000, false, 1000, 10000) == 10000 && nextBackoff(10000, true, 1000, 10000) == 1000);
  CHECK(elapsed(5, 0xFFFFFFF0u, 20));  // przepełnienie millis()
}

void setup() {
  Serial.begin(115200);
  delay(500);
  runTests();
  Serial.printf("%s (%d/%d)\n", fails ? "FAILED" : "ALL PASS", total - fails, total);
}

void loop() { delay(1000); }
