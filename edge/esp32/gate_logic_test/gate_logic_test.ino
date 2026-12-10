// Samotest logiki SmartGate na płytce (bez sieci i bez elementu wykonawczego — żaden pin nie jest sterowany).
// Wgraj, otwórz monitor portu szeregowego 115200: oczekiwane „ALL PASS”.
#include "../smartgate/gate_logic.h"

static int fails = 0, total = 0;
#define CHECK(cond)                                              \
  do {                                                           \
    total++;                                                     \
    if (!(cond)) {                                               \
      fails++;                                                   \
      Serial.printf("FAIL line %d: %s\n", __LINE__, #cond);      \
    }                                                            \
  } while (0)

void runTests() {
  using namespace gate;
  int64_t ms = 0;
  // ISO 8601 UTC
  CHECK(parseIsoUtcMs("1970-01-01T00:00:00.000Z", ms) && ms == 0);
  CHECK(parseIsoUtcMs("2026-12-10T12:26:28.820Z", ms) && ms == 1796905588820LL);
  CHECK(parseIsoUtcMs("2026-12-10T12:26:28Z", ms) && ms == 1796905588000LL);
  CHECK(!parseIsoUtcMs("2026-12-10T12:26:28+01:00", ms));
  CHECK(!parseIsoUtcMs("2026-12-10 12:26:28Z", ms));
  CHECK(!parseIsoUtcMs("", ms));

  // JSON: null i obiekt, pola tylko z zakresu obiektu
  const char* idle = "{\"command\":null,\"serverNow\":\"2026-12-10T12:00:00.000Z\"}";
  const char *b, *e;
  bool isNull = false;
  CHECK(jsonObject(idle, "command", b, e, isNull) && isNull);
  const char* cmd = "{\"command\":{\"id\":\"cmd-abc_1\",\"type\":\"UNLOCK\",\"expiresAt\":\"2026-12-10T12:00:15.000Z\"},\"serverNow\":\"2026-12-10T12:00:00.000Z\",\"id\":\"outer\"}";
  CHECK(jsonObject(cmd, "command", b, e, isNull) && !isNull);
  char v[72];
  CHECK(jsonString(b, e, "id", v, sizeof(v)) && strcmp(v, "cmd-abc_1") == 0);
  CHECK(jsonString(b, e, "type", v, sizeof(v)) && strcmp(v, "UNLOCK") == 0);
  CHECK(jsonString(cmd, cmd + strlen(cmd), "serverNow", v, sizeof(v)) && strcmp(v, "2026-12-10T12:00:00.000Z") == 0);
  CHECK(!jsonString(b, e, "missing", v, sizeof(v)));
  const char* esc = "{\"id\":\"a\\\"b\"}";
  CHECK(!jsonString(esc, esc + strlen(esc), "id", v, sizeof(v)));  // escape → odrzucone
  char tiny[4];
  CHECK(!jsonString(b, e, "id", tiny, sizeof(tiny)));  // za długie → odrzucone

  // ID w ścieżce URL
  CHECK(validCommandId("cmd-1a2b_C"));
  CHECK(!validCommandId(""));
  CHECK(!validCommandId("../etc"));
  CHECK(!validCommandId("a b"));

  // Decyzja wg zegara serwera
  uint32_t deadline = 0;
  CHECK(evaluate("UNLOCK", "2026-12-10T12:00:15.000Z", "2026-12-10T12:00:00.000Z", 1000, 60000, deadline) == Verdict::EXECUTE && deadline == 16000);
  CHECK(evaluate("UNLOCK", "2026-12-10T12:00:00.000Z", "2026-12-10T12:00:00.000Z", 0, 60000, deadline) == Verdict::EXPIRED);
  CHECK(evaluate("UNLOCK", "2026-12-10T11:59:00.000Z", "2026-12-10T12:00:00.000Z", 0, 60000, deadline) == Verdict::EXPIRED);
  CHECK(evaluate("UNLOCK", "2026-12-10T12:10:00.000Z", "2026-12-10T12:00:00.000Z", 0, 60000, deadline) == Verdict::TTL_TOO_LONG);
  CHECK(evaluate("OPEN_FOREVER", "2026-12-10T12:00:15.000Z", "2026-12-10T12:00:00.000Z", 0, 60000, deadline) == Verdict::UNSUPPORTED_COMMAND);
  CHECK(evaluate("UNLOCK", "garbage", "2026-12-10T12:00:00.000Z", 0, 60000, deadline) == Verdict::INVALID_TIMESTAMP);

  // Deadline z marginesem, odporny na przepełnienie millis()
  CHECK(beforeDeadline(1000, 5000, 500));
  CHECK(!beforeDeadline(4600, 5000, 500));
  CHECK(beforeDeadline(0xFFFFFF00u, 0x00000400u, 500));  // przez zawinięcie licznika
  CHECK(!beforeDeadline(0x00000400u, 0xFFFFFF00u, 500));
}

void setup() {
  Serial.begin(115200);
  delay(500);
  runTests();
  Serial.printf("%s — %d/%d\n", fails == 0 ? "ALL PASS" : "FAILURES", total - fails, total);
}

void loop() { delay(1000); }
