// SPORTGRID CONTROL — firmware ESP32 (Arduino-ESP32 core 3.x + ArduinoJson 7.x).
//
// Jedna płytka, wiele niezależnych wyjść (konfiguracja z backendu, GET /config):
//   - LIGHT        — dioda LED na GPIO (domyślnie 4) = oświetlenie obiektu,
//   - SERVO_ACCESS — serwo SG90 na GPIO (domyślnie 18) = zamek elektroniczny (impuls otwarcia).
//
// Protokół: HTTP polling (bez MQTT) — GET /commands/next?v=2 co 1 s, POST /heartbeat co 5 s,
// POST /commands/:id/ack po wykonaniu. Szczegóły: edge/esp32/README.md.
//
// Gwarancje (dlaczego tak):
//   - stan bezpieczny od pierwszej instrukcji (LED wyłączony, serwo w pozycji zamkniętej),
//   - ID komendy zapisane w NVS PRZED wykonaniem → ponowne dostarczenie lub restart nie otwiera zamka drugi raz,
//   - ACK dopiero PO wykonaniu i odczycie pinu (readback) — backend nigdy nie widzi sukcesu bez płytki,
//   - zaległy ACK trzymany w NVS i ponawiany (także po restarcie),
//   - TTL wg zegara serwera (expiresAt − serverNow), nie zegara płytki,
//   - utrata Wi-Fi: wyjścia zachowują ostatni stan (bezpieczne przy niskim napięciu), brak wykonania komend,
//   - token i hasło Wi-Fi nigdy nie trafiają do logu.
//
// TYLKO NISKIE NAPIĘCIE (LED + rezystor, SG90 z 5 V USB). Nigdy nie podłączać sieci 230 V.

#include <WiFi.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include <esp_task_wdt.h>
#include <esp_system.h>
#include <esp_timer.h>
#include "config.h"
#include "control_logic.h"
#include "sgc_types.h"  // typy w osobnym pliku: preprocesor .ino generuje prototypy funkcji przed definicjami w szkicu

#define FW_VERSION "sgc-1.0.0"

static const uint32_t POLL_MS = 1000;
static const uint32_t HEARTBEAT_MS = 5000;
static const uint32_t HTTP_TIMEOUT_MS = 4000;
static const uint32_t MAX_BACKOFF_MS = 10000;
static const uint32_t WIFI_RETRY_MS = 10000;
static const uint32_t CONFIG_RETRY_MS = 5000;  // nie częściej — gdy /config zwraca błąd
static const uint32_t SERVO_SETTLE_MS = 400;
static const uint32_t SERVO_MAX_PULSE_MS = 10000;
static const uint32_t SERVO_MIN_PULSE_MS = 500;
static const uint32_t WDT_TIMEOUT_MS = 30000;
static const int BROWNOUT_INHIBIT_AFTER = 3;          // tyle resetów brownout z rzędu => serwo wyłączone (przerwanie pętli resetów)
static const uint32_t BROWNOUT_CLEAR_AFTER_MS = 60000;  // stabilna praca przez 60 s zeruje licznik

#if defined(CONFIG_IDF_TARGET_ESP32S3)
static const sgc::Chip CHIP = sgc::Chip::ESP32S3;
#elif defined(CONFIG_IDF_TARGET_ESP32C3)
static const sgc::Chip CHIP = sgc::Chip::ESP32C3;
#elif defined(CONFIG_IDF_TARGET_ESP32)
static const sgc::Chip CHIP = sgc::Chip::ESP32;
#else
static const sgc::Chip CHIP = sgc::Chip::OTHER;
#endif

Output outs[MAX_OUTPUTS];
int outCount = 0;
char appliedCfg[24] = "";   // wersja konfiguracji zastosowana na płytce ("" = wartości domyślne z config.h)
char expectedCfg[24] = "";  // wersja, którą ostatnio podał serwer
char rejectedCfg[24] = "";  // wersja odrzucona (np. GPIO_NOT_ALLOWED) — nie pobieramy jej w kółko
char cfgError[100] = "";

Preferences nvs;
sgc::Ring ring;
WiFiClient plainClient;
WiFiClientSecure tlsClient;
bool useTls = false;

bool wifiWasConnected = false;
uint32_t lastWifiBegin = 0, lastPoll = 0, lastHeartbeat = 0, lastConfigTry = 0;
uint32_t pollBackoffMs = POLL_MS;
bool needConfig = true;
bool forceHeartbeat = false;
bool servoInhibited = false;   // po serii resetów brownout serwo nie jest podłączane (zasilanie za słabe)
bool brownoutCleared = false;

// ======================================================================================
// Wyjścia
// ======================================================================================

int findOutput(const char* key) {
  for (int i = 0; i < outCount; i++)
    if (strcmp(outs[i].key, key) == 0) return i;
  return -1;
}

int firstOfKind(OutKind k) {
  for (int i = 0; i < outCount; i++)
    if (outs[i].kind == k) return i;
  return -1;
}

inline int lightLevelFor(const Output& o, bool on) { return (on == o.activeHigh) ? HIGH : LOW; }

/** Rzeczywisty poziom pinu (digitalRead), nie zapamiętana intencja — to raportujemy do backendu. */
inline int lightReadLevel(const Output& o) { return digitalRead(o.gpio); }

inline bool lightIsOn(const Output& o) { return (lightReadLevel(o) == HIGH) == o.activeHigh; }

const char* outputState(const Output& o) {
  if (o.kind == K_LIGHT) return lightIsOn(o) ? "ON" : "OFF";
  if (!o.servoAttached) return "UNKNOWN";
  return o.servoOpen ? "UNLOCKED" : "LOCKED";
}

/** Czujnik (np. kontaktron do GND, INPUT_PULLUP): LOW = ACTIVE. nullptr = brak czujnika. */
const char* sensorState(const Output& o) {
  if (o.sensorGpio < 0) return nullptr;
  return digitalRead(o.sensorGpio) == LOW ? "ACTIVE" : "INACTIVE";
}

void servoWriteDeg(Output& o, int deg) {
  if (o.servoAttached) ledcWrite(o.gpio, sgc::servoDuty(deg));
}

void deinitOutputs() {
  for (int i = 0; i < outCount; i++) {
    Output& o = outs[i];
    if (o.kind == K_SERVO && o.servoAttached) {
      servoWriteDeg(o, o.closedDeg);  // zamek zamknięty zanim odłączymy PWM
      delay(SERVO_SETTLE_MS);
      ledcDetach(o.gpio);
    }
    // stary pin jako wejście = wysoka impedancja, nic nie steruje przewodem
    pinMode(o.gpio, INPUT);
    if (o.sensorGpio >= 0) pinMode(o.sensorGpio, INPUT);
  }
  outCount = 0;
}

void initOutput(Output& o, bool lightOn) {
  o.servoAttached = false;
  o.servoOpen = false;
  if (o.kind == K_LIGHT) {
    // W Arduino-ESP32 tryb OUTPUT ma włączony bufor wejściowy, więc digitalRead zwraca rzeczywisty poziom pinu.
    pinMode(o.gpio, OUTPUT);
    digitalWrite(o.gpio, lightLevelFor(o, lightOn));
  } else if (servoInhibited) {
    Serial.printf("[servo] NIE podłączono gpio=%d — %d resety brownout z rzędu. Zasil SG90 z 5V (VIN/USB), wspólne GND, kondensator 470uF\n",
                  o.gpio, BROWNOUT_INHIBIT_AFTER);
  } else {
    o.servoAttached = ledcAttach(o.gpio, sgc::SERVO_FREQ_HZ, sgc::SERVO_RES_BITS);
    if (o.servoAttached) {
      servoWriteDeg(o, o.closedDeg);
    } else {
      Serial.printf("[servo] ledcAttach FAILED gpio=%d — serwo niedostępne\n", o.gpio);
    }
  }
  if (o.sensorGpio >= 0) pinMode(o.sensorGpio, INPUT_PULLUP);
}

/**
 * Waliduje i stosuje listę wyjść (format GET /config). Przy błędzie NIE zmienia bieżącej konfiguracji
 * i ustawia cfgError — płytka nadal działa na poprzednich pinach, a operator widzi błąd w panelu.
 */
bool applyOutputs(JsonArrayConst arr, const char* version) {
  if (arr.isNull()) {  // brak pola "outputs" = uszkodzona odpowiedź; nie zdejmujemy działających wyjść
    snprintf(cfgError, sizeof(cfgError), "CONFIG_WITHOUT_OUTPUTS");
    return false;
  }
  Output next[MAX_OUTPUTS];
  int n = 0;
  for (JsonObjectConst j : arr) {
    if (n >= MAX_OUTPUTS) {
      snprintf(cfgError, sizeof(cfgError), "TOO_MANY_OUTPUTS");
      return false;
    }
    if (j["enabled"].is<bool>() && !j["enabled"].as<bool>()) continue;
    Output o;
    memset(&o, 0, sizeof(o));
    const char* key = j["key"] | "";
    const char* kind = j["kind"] | "";
    if (!sgc::validOutputKey(key)) {
      snprintf(cfgError, sizeof(cfgError), "INVALID_OUTPUT_KEY");
      return false;
    }
    strncpy(o.key, key, sizeof(o.key) - 1);
    if (strcmp(kind, "LIGHT") == 0) o.kind = K_LIGHT;
    else if (strcmp(kind, "SERVO_ACCESS") == 0) o.kind = K_SERVO;
    else {
      snprintf(cfgError, sizeof(cfgError), "UNSUPPORTED_OUTPUT_KIND:%s", key);
      return false;
    }
    o.gpio = j["gpio"] | -1;
    o.activeHigh = j["activeHigh"] | true;
    o.closedDeg = sgc::clampDeg(j["closedDeg"] | SERVO_CLOSED_DEG);
    o.openDeg = sgc::clampDeg(j["openDeg"] | SERVO_OPEN_DEG);
    o.pulseMs = j["pulseMs"] | 3000;
    o.sensorGpio = j["sensorGpio"].isNull() ? -1 : (int)(j["sensorGpio"] | -1);
    if (!sgc::gpioAllowed(CHIP, o.gpio)) {
      snprintf(cfgError, sizeof(cfgError), "GPIO_NOT_ALLOWED:%d", o.gpio);
      return false;
    }
    if (o.sensorGpio >= 0 && (!sgc::sensorGpioAllowed(CHIP, o.sensorGpio) || o.sensorGpio == o.gpio)) {
      snprintf(cfgError, sizeof(cfgError), "GPIO_NOT_ALLOWED:%d", o.sensorGpio);
      return false;
    }
    for (int k = 0; k < n; k++) {
      if (next[k].gpio == o.gpio || next[k].sensorGpio == o.gpio || (o.sensorGpio >= 0 && next[k].gpio == o.sensorGpio)) {
        snprintf(cfgError, sizeof(cfgError), "GPIO_CONFLICT:%d", o.gpio);
        return false;
      }
      if (strcmp(next[k].key, o.key) == 0) {
        snprintf(cfgError, sizeof(cfgError), "DUPLICATE_KEY:%s", o.key);
        return false;
      }
    }
    next[n++] = o;
  }

  // Zachowaj stan świateł, które zostały na tym samym pinie — zmiana etykiety lub mocy nie może gasić hali.
  bool keepOn[MAX_OUTPUTS] = {false};
  for (int k = 0; k < n; k++) {
    int old = findOutput(next[k].key);
    if (old >= 0 && next[k].kind == K_LIGHT && outs[old].kind == K_LIGHT && outs[old].gpio == next[k].gpio) keepOn[k] = lightIsOn(outs[old]);
  }

  deinitOutputs();
  for (int k = 0; k < n; k++) {
    outs[k] = next[k];
    initOutput(outs[k], keepOn[k]);
  }
  outCount = n;
  strncpy(appliedCfg, version ? version : "", sizeof(appliedCfg) - 1);
  appliedCfg[sizeof(appliedCfg) - 1] = '\0';
  cfgError[0] = '\0';
  rejectedCfg[0] = '\0';

  Serial.printf("[cfg] applied %s", appliedCfg[0] ? appliedCfg : "(defaults)");
  for (int i = 0; i < outCount; i++) Serial.printf(" %s=%d", outs[i].key, outs[i].gpio);
  Serial.println();
  return true;
}

/** Konfiguracja z config.h — używana przy pierwszym starcie, zanim backend poda /config. */
void applyDefaults() {
  JsonDocument d;
  JsonArray a = d["outputs"].to<JsonArray>();
  JsonObject led = a.add<JsonObject>();
  led["key"] = "led";
  led["kind"] = "LIGHT";
  led["gpio"] = DEFAULT_LED_GPIO;
  led["activeHigh"] = true;
  JsonObject sv = a.add<JsonObject>();
  sv["key"] = "servo";
  sv["kind"] = "SERVO_ACCESS";
  sv["gpio"] = DEFAULT_SERVO_GPIO;
  sv["closedDeg"] = SERVO_CLOSED_DEG;
  sv["openDeg"] = SERVO_OPEN_DEG;
  sv["pulseMs"] = 3000;
  if (!applyOutputs(d["outputs"].as<JsonArrayConst>(), "")) Serial.printf("[cfg] defaults rejected: %s\n", cfgError);
}

// ======================================================================================
// NVS: pierścień deduplikacji, wyniki komend, zaległy ACK
// ======================================================================================

void ackToStr(const AckData& a, char* out, size_t n) { snprintf(out, n, "%s|%s|%s|%s|%d", a.result, a.reason, a.key, a.state, a.level); }

bool ackFromStr(const String& s, AckData& a) {
  memset(&a, 0, sizeof(a));
  a.level = -1;
  if (!s.length()) return false;
  char buf[120];
  strncpy(buf, s.c_str(), sizeof(buf) - 1);
  buf[sizeof(buf) - 1] = '\0';
  char* parts[5] = {nullptr};
  int p = 0;
  parts[p++] = buf;
  for (char* c = buf; *c && p < 5; c++)
    if (*c == '|') {
      *c = '\0';
      parts[p++] = c + 1;
    }
  if (p < 5) return false;
  strncpy(a.result, parts[0], sizeof(a.result) - 1);
  strncpy(a.reason, parts[1], sizeof(a.reason) - 1);
  strncpy(a.key, parts[2], sizeof(a.key) - 1);
  strncpy(a.state, parts[3], sizeof(a.state) - 1);
  a.level = atoi(parts[4]);
  return a.result[0] != '\0';
}

void loadRing() {
  ring.clear();
  char k[8];
  for (int i = 0; i < sgc::RING_SIZE; i++) {
    snprintf(k, sizeof(k), "s%d", i);
    String v = nvs.getString(k, "");
    strncpy(ring.ids[i], v.c_str(), sgc::ID_LEN - 1);
  }
  ring.next = nvs.getInt("sidx", 0) % sgc::RING_SIZE;
}

/** Zapis ID do NVS PRZED wykonaniem; wynik jeszcze nieznany (pusty). */
int markSeen(const char* id) {
  int slot = ring.add(id);
  char k[8];
  snprintf(k, sizeof(k), "s%d", slot);
  nvs.putString(k, id);
  snprintf(k, sizeof(k), "r%d", slot);
  nvs.putString(k, "");
  nvs.putInt("sidx", ring.next);
  return slot;
}

void storeResult(int slot, const AckData& a) {
  char k[8], v[120];
  snprintf(k, sizeof(k), "r%d", slot);
  ackToStr(a, v, sizeof(v));
  nvs.putString(k, v);
}

bool loadResult(int slot, AckData& a) {
  char k[8];
  snprintf(k, sizeof(k), "r%d", slot);
  return ackFromStr(nvs.getString(k, ""), a);
}

void setPendingAck(const char* id, const AckData& a) {
  char v[120];
  ackToStr(a, v, sizeof(v));
  nvs.putString("pid", id);
  nvs.putString("pack", v);
}

void clearPendingAck() {
  nvs.remove("pid");
  nvs.remove("pack");
}

// ======================================================================================
// HTTP
// ======================================================================================

/** Zwraca kod HTTP albo wartość < 0 przy błędzie sieci/TLS/timeout. Token tylko w nagłówku, nigdy w logu. */
int httpCall(const char* method, const String& path, const String& body, String& resp) {
  if (WiFi.status() != WL_CONNECTED) return -100;
  HTTPClient http;
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.setConnectTimeout(HTTP_TIMEOUT_MS);
  http.setReuse(false);
  String url = String(BACKEND_URL) + "/api/v1/devices/" + DEVICE_ID + path;
  bool began = useTls ? http.begin(tlsClient, url) : http.begin(plainClient, url);
  if (!began) return -101;
  http.addHeader("Authorization", String("Bearer ") + DEVICE_TOKEN);
  http.addHeader("Accept", "application/json");
  int code;
  if (strcmp(method, "GET") == 0) {
    code = http.GET();
  } else {
    http.addHeader("Content-Type", "application/json");
    code = http.POST(body);
  }
  if (code > 0) resp = http.getString();
  http.end();
  if (code == 401) Serial.println("[http] 401 — zły DEVICE_TOKEN (wygeneruj nowy w panelu i wklej do config.h)");
  if (code == 403) Serial.println("[http] 403 — token należy do innego urządzenia niż DEVICE_ID");
  return code;
}

/** Serwer mówi, jaką wersję konfiguracji ma dla nas — różna od zastosowanej → pobierz /config. */
void noteServerConfigVersion(JsonDocument& doc) {
  const char* v = doc["configVersion"] | "";
  if (!v[0]) return;
  if (strcmp(v, expectedCfg) != 0) {
    strncpy(expectedCfg, v, sizeof(expectedCfg) - 1);
    expectedCfg[sizeof(expectedCfg) - 1] = '\0';
  }
  if (strcmp(v, appliedCfg) != 0 && strcmp(v, rejectedCfg) != 0) needConfig = true;
}

bool fetchConfig() {
  lastConfigTry = millis();
  String resp;
  int code = httpCall("GET", "/config", "", resp);
  if (code != 200) {
    Serial.printf("[cfg] GET /config http=%d — zostaje bieżąca konfiguracja\n", code);
    return false;
  }
  JsonDocument doc;
  if (deserializeJson(doc, resp)) {
    Serial.println("[cfg] nieczytelna odpowiedź /config");
    return false;
  }
  const char* ver = doc["configVersion"] | "";
  needConfig = false;
  if (!applyOutputs(doc["outputs"].as<JsonArrayConst>(), ver)) {
    strncpy(rejectedCfg, ver, sizeof(rejectedCfg) - 1);
    Serial.printf("[cfg] ODRZUCONO %s: %s — działa poprzednia konfiguracja\n", ver, cfgError);
    forceHeartbeat = true;  // zgłoś configError od razu
    return false;
  }
  strncpy(expectedCfg, ver, sizeof(expectedCfg) - 1);
  nvs.putString("cfg", resp);  // kopia na wypadek restartu bez sieci
  forceHeartbeat = true;
  return true;
}

/** true = ACK przyjęty (2xx) albo odrzucony definitywnie (4xx poza 429, np. 410 po TTL) — nie ponawiamy. */
bool sendAck(const char* id, const AckData& a) {
  JsonDocument d;
  d["result"] = a.result;
  if (strcmp(a.result, "FAILURE") == 0) d["reason"] = a.reason[0] ? a.reason : "UNKNOWN";
  if (a.key[0] && a.state[0]) {
    JsonObject o = d["output"].to<JsonObject>();
    o["key"] = a.key;
    o["state"] = a.state;
    if (a.level >= 0) o["level"] = a.level;
    else o["level"] = nullptr;
  }
  String body;
  serializeJson(d, body);
  String resp;
  int code = httpCall("POST", String("/commands/") + id + "/ack", body, resp);
  JsonDocument r;
  const char* status = "?";
  if (code > 0 && !deserializeJson(r, resp)) status = r["status"] | (r["error"]["code"] | "?");
  Serial.printf("[ack] id=%s %s%s%s %d status=%s\n", id, a.result, a.reason[0] ? " " : "", a.reason, code, status);
  if (code >= 200 && code < 300) return true;
  if (code >= 400 && code < 500 && code != 429) return true;
  return false;
}

bool flushPendingAck() {
  String id = nvs.getString("pid", "");
  if (!id.length()) return true;
  AckData a;
  if (!ackFromStr(nvs.getString("pack", ""), a)) {
    clearPendingAck();
    return true;
  }
  Serial.printf("[ack] retry pending id=%s\n", id.c_str());
  if (sendAck(id.c_str(), a)) {
    clearPendingAck();
    return true;
  }
  return false;
}

/** Zapisz wynik (NVS), ustaw zaległy ACK, wyślij. Kolejność: najpierw trwały zapis, potem sieć. */
void finishCommand(int slot, const char* id, const AckData& a) {
  storeResult(slot, a);
  setPendingAck(id, a);
  if (sendAck(id, a)) clearPendingAck();
}

void fail(AckData& a, const char* reason) {
  strcpy(a.result, "FAILURE");
  strncpy(a.reason, reason, sizeof(a.reason) - 1);
}

// ======================================================================================
// Wykonanie komend
// ======================================================================================

void execSetOutput(JsonObjectConst c, AckData& a) {
  const char* key = c["output"] | "";
  const char* state = c["state"] | "";
  int gpio = c["gpio"] | -1;
  int idx = findOutput(key);
  strncpy(a.key, key, sizeof(a.key) - 1);
  if (idx < 0) return fail(a, "UNKNOWN_OUTPUT");
  Output& o = outs[idx];
  if (o.kind != K_LIGHT) return fail(a, "UNSUPPORTED_COMMAND");
  if (gpio != o.gpio) {
    // Serwer ma inną mapę pinów niż płytka — nie sterujemy „na ślepo” innym przewodem.
    needConfig = true;
    return fail(a, "CONFIG_MISMATCH");
  }
  if (!sgc::gpioAllowed(CHIP, o.gpio)) return fail(a, "GPIO_NOT_ALLOWED");
  bool on;
  if (strcmp(state, "ON") == 0) on = true;
  else if (strcmp(state, "OFF") == 0) on = false;
  else return fail(a, "UNSUPPORTED_COMMAND");

  int want = lightLevelFor(o, on);
  digitalWrite(o.gpio, want);
  delay(5);
  int got = lightReadLevel(o);  // readback: potwierdzamy tylko to, co faktycznie jest na pinie
  strncpy(a.state, lightIsOn(o) ? "ON" : "OFF", sizeof(a.state) - 1);
  a.level = got;
  if (got != want) return fail(a, "READBACK_MISMATCH");
  strcpy(a.result, "SUCCESS");
}

void execPulseServo(JsonObjectConst c, AckData& a) {
  const char* key = c["output"] | "";
  int gpio = c["gpio"] | -1;
  int idx = findOutput(key);
  strncpy(a.key, key, sizeof(a.key) - 1);
  if (idx < 0) return fail(a, "UNKNOWN_OUTPUT");
  Output& o = outs[idx];
  if (o.kind != K_SERVO) return fail(a, "UNSUPPORTED_COMMAND");
  if (gpio != o.gpio) {
    needConfig = true;
    return fail(a, "CONFIG_MISMATCH");
  }
  if (!o.servoAttached) return fail(a, "SERVO_NOT_ATTACHED");
  uint32_t dur = c["durationMs"] | o.pulseMs;
  if (dur > SERVO_MAX_PULSE_MS) dur = SERVO_MAX_PULSE_MS;  // twardy limit otwarcia zamka
  if (dur < SERVO_MIN_PULSE_MS) dur = SERVO_MIN_PULSE_MS;
  // Kąty z komendy (migawka serwera) mają pierwszeństwo, ale zawsze w zakresie 0..180.
  o.openDeg = sgc::clampDeg(c["openDeg"] | o.openDeg);
  o.closedDeg = sgc::clampDeg(c["closedDeg"] | o.closedDeg);

  servoWriteDeg(o, o.openDeg);
  delay(SERVO_SETTLE_MS);  // SG90 potrzebuje ~0,3 s na 90°
  o.servoOpen = true;
  o.servoOpenedAt = millis();
  o.servoHoldMs = dur;
  strcpy(a.result, "SUCCESS");
  strcpy(a.state, "UNLOCKED");
  a.level = -1;
  Serial.printf("[servo] open %d deg, return in %lu ms\n", o.openDeg, (unsigned long)dur);
}

/** Powrót serwa po czasie impulsu — nieblokujący, sprawdzany w loop(). */
void serviceServos() {
  for (int i = 0; i < outCount; i++) {
    Output& o = outs[i];
    if (o.kind == K_SERVO && o.servoOpen && sgc::elapsed(millis(), o.servoOpenedAt, o.servoHoldMs)) {
      servoWriteDeg(o, o.closedDeg);
      o.servoOpen = false;
      Serial.printf("[servo] returned closed (%s, %d deg)\n", o.key, o.closedDeg);
      forceHeartbeat = true;
    }
  }
}

/** Duplikat: tylko ponowny ACK z zapisanym wynikiem, bez ponownego wykonania. */
void reAck(int slot, const char* id, const char* type, JsonObjectConst c) {
  AckData a;
  if (!loadResult(slot, a)) {
    // ID zapisane, ale wynik nie — restart w trakcie wykonania. Nie powtarzamy fizycznej akcji.
    memset(&a, 0, sizeof(a));
    a.level = -1;
    const char* key = c["output"] | "";
    int idx = findOutput(key);
    if (strcmp(type, "SET_OUTPUT") == 0 && idx >= 0 && outs[idx].kind == K_LIGHT) {
      // Dla światła możemy uczciwie odpowiedzieć odczytem pinu: czy stan jest taki, jak żądany.
      const char* want = c["state"] | "";
      strncpy(a.key, key, sizeof(a.key) - 1);
      strncpy(a.state, lightIsOn(outs[idx]) ? "ON" : "OFF", sizeof(a.state) - 1);
      a.level = lightReadLevel(outs[idx]);
      if (strcmp(a.state, want) == 0) strcpy(a.result, "SUCCESS");
      else fail(a, "DUPLICATE_UNKNOWN_RESULT");
    } else {
      fail(a, "DUPLICATE_UNKNOWN_RESULT");
    }
    storeResult(slot, a);
  }
  Serial.printf("[cmd] id=%s duplicate — re-ACK only (no execution)\n", id);
  setPendingAck(id, a);
  if (sendAck(id, a)) clearPendingAck();
}

/** Jeden cykl odpytywania. false = błąd sieci/serwera (włącza backoff). */
bool pollOnce() {
  if (!flushPendingAck()) return false;  // nie bierzemy nowej komendy, dopóki stary ACK nie dotrze

  String resp;
  uint32_t sentAt = millis();
  int code = httpCall("GET", "/commands/next?v=2", "", resp);
  if (code != 200) {
    Serial.printf("[poll] http=%d — brak wykonania, backoff\n", code);
    return false;
  }
  JsonDocument doc;
  if (deserializeJson(doc, resp)) {
    Serial.println("[poll] nieczytelna odpowiedź — brak wykonania");
    return false;
  }
  noteServerConfigVersion(doc);
  JsonObjectConst c = doc["command"].as<JsonObjectConst>();
  if (c.isNull()) return true;

  const char* id = c["id"] | "";
  const char* type = c["type"] | "";
  const char* expiresAt = c["expiresAt"] | "";
  const char* serverNow = doc["serverNow"] | "";
  if (!sgc::validCommandId(id)) {
    Serial.println("[poll] nieprawidłowe id komendy — zignorowano");
    return false;
  }

  int slot = ring.find(id);
  if (slot >= 0) {
    reAck(slot, id, type, c);
    return true;
  }
  slot = markSeen(id);  // trwale PRZED jakąkolwiek akcją fizyczną

  AckData a;
  memset(&a, 0, sizeof(a));
  a.level = -1;

  int64_t remaining = 0;
  sgc::Ttl v = sgc::ttlVerdict(expiresAt, serverNow, remaining);
  if (v != sgc::Ttl::OK) {
    Serial.printf("[cmd] id=%s %s odrzucone: TTL (%lld ms)\n", id, type, (long long)remaining);
    fail(a, "TTL_EXPIRED_ON_DEVICE");
    finishCommand(slot, id, a);
    return true;
  }
  // Lokalny deadline liczony od WYSŁANIA zapytania — pesymistycznie wobec opóźnień sieci.
  uint32_t deadline = sentAt + (uint32_t)remaining;
  if ((int32_t)(deadline - (millis() + (uint32_t)sgc::TTL_MIN_MS)) <= 0) {
    fail(a, "TTL_EXPIRED_ON_DEVICE");
    finishCommand(slot, id, a);
    return true;
  }

  if (strcmp(type, "SET_OUTPUT") == 0) {
    Serial.printf("[cmd] id=%s SET_OUTPUT %s->%s gpio=%d\n", id, (const char*)(c["output"] | "?"), (const char*)(c["state"] | "?"),
                  (int)(c["gpio"] | -1));
    execSetOutput(c, a);
  } else if (strcmp(type, "PULSE_SERVO") == 0) {
    Serial.printf("[cmd] id=%s PULSE_SERVO %s gpio=%d %dms\n", id, (const char*)(c["output"] | "?"), (int)(c["gpio"] | -1),
                  (int)(c["durationMs"] | 0));
    execPulseServo(c, a);
  } else {
    Serial.printf("[cmd] id=%s %s — nieobsługiwane przez tę płytkę\n", id, type);
    fail(a, "UNSUPPORTED_COMMAND");
  }
  finishCommand(slot, id, a);
  forceHeartbeat = true;  // panel szybciej zobaczy nowy stan wyjść
  return true;
}

// ======================================================================================
// Heartbeat
// ======================================================================================

void heartbeat() {
  JsonDocument d;
  d["doorState"] = "UNKNOWN";  // pole wymagane przez stary kontrakt; stan zamka raportujemy w outputs
  d["firmwareVersion"] = FW_VERSION;
  d["protocolVersion"] = 2;
  if (appliedCfg[0]) d["configVersion"] = appliedCfg;
  if (cfgError[0]) d["configError"] = cfgError;
  else d["configError"] = nullptr;
  d["uptimeS"] = (uint32_t)(esp_timer_get_time() / 1000000ULL);  // 64-bit, bez przepełnienia millis() po 49 dniach
  d["rssi"] = WiFi.RSSI();
  d["ip"] = WiFi.localIP().toString();
  d["freeHeap"] = ESP.getFreeHeap();
  JsonArray arr = d["outputs"].to<JsonArray>();
  String summary;
  for (int i = 0; i < outCount; i++) {
    Output& o = outs[i];
    JsonObject j = arr.add<JsonObject>();
    j["key"] = o.key;
    j["gpio"] = o.gpio;
    j["state"] = outputState(o);
    if (o.kind == K_LIGHT) j["level"] = lightReadLevel(o);
    else j["level"] = nullptr;
    const char* s = sensorState(o);
    if (s) j["sensorState"] = s;
    else j["sensorState"] = nullptr;
    summary += String(" ") + o.key + "=" + outputState(o);
  }
  String body, resp;
  serializeJson(d, body);
  int code = httpCall("POST", "/heartbeat", body, resp);
  Serial.printf("[hb] %d%s\n", code, summary.c_str());
  if (code == 200) {
    JsonDocument r;
    if (!deserializeJson(r, resp)) noteServerConfigVersion(r);
  }
}

// ======================================================================================
// Komendy z portu szeregowego (debug bez backendu)
// ======================================================================================

void printStatus() {
  Serial.printf("[status] fw=%s chip=%s wifi=%s ip=%s rssi=%d cfg=%s expected=%s err=%s\n", FW_VERSION, ESP.getChipModel(),
                WiFi.status() == WL_CONNECTED ? "connected" : "DISCONNECTED", WiFi.localIP().toString().c_str(), WiFi.RSSI(),
                appliedCfg[0] ? appliedCfg : "(defaults)", expectedCfg[0] ? expectedCfg : "-", cfgError[0] ? cfgError : "-");
  for (int i = 0; i < outCount; i++) {
    Output& o = outs[i];
    const char* s = sensorState(o);
    Serial.printf("[status]   %s kind=%s gpio=%d state=%s level=%d sensor=%s\n", o.key, o.kind == K_LIGHT ? "LIGHT" : "SERVO", o.gpio,
                  outputState(o), o.kind == K_LIGHT ? lightReadLevel(o) : -1, s ? s : "brak");
  }
  Serial.printf("[status] pending ACK: %s, heap=%u\n", nvs.getString("pid", "-").c_str(), ESP.getFreeHeap());
}

void handleSerial() {
  while (Serial.available()) {
    char ch = Serial.read();
    if (ch == 's') {
      printStatus();
    } else if (ch == 'l') {
      int i = firstOfKind(K_LIGHT);
      if (i < 0) {
        Serial.println("[local] brak wyjścia LIGHT");
        continue;
      }
      bool on = !lightIsOn(outs[i]);
      digitalWrite(outs[i].gpio, lightLevelFor(outs[i], on));
      Serial.printf("[local] LOCAL %s->%s gpio=%d (zgłoszone w następnym heartbeat)\n", outs[i].key, on ? "ON" : "OFF", outs[i].gpio);
      forceHeartbeat = true;
    } else if (ch == 'v') {
      int i = firstOfKind(K_SERVO);
      if (i < 0 || !outs[i].servoAttached) {
        Serial.println("[local] brak serwa");
        continue;
      }
      Serial.printf("[local] servo self-test gpio=%d: %d -> %d deg\n", outs[i].gpio, outs[i].closedDeg, outs[i].openDeg);
      servoWriteDeg(outs[i], outs[i].openDeg);
      outs[i].servoOpen = true;
      outs[i].servoOpenedAt = millis();
      outs[i].servoHoldMs = 1500;
    } else if (ch == 'p') {
      // Diagnostyka PWM: próbkujemy poziom pinu serwa przez 200 ms (10 okresów 50 Hz).
      // Oczekiwane wypełnienie: ~2,5% przy 0°, ~7% przy 90°. 0% = z pinu nie wychodzi sygnał.
      int i = firstOfKind(K_SERVO);
      if (i < 0) { Serial.println("[pwm] brak wyjścia SERVO"); continue; }
      uint32_t hi = 0, n = 0, t0 = micros();
      while (micros() - t0 < 200000u) { hi += digitalRead(outs[i].gpio) == HIGH; n++; }
      Serial.printf("[pwm] gpio=%d attached=%d open=%d samples=%lu high=%.2f%% (0deg~2.5%%, 90deg~7%%)\n", outs[i].gpio,
                    outs[i].servoAttached, outs[i].servoOpen, (unsigned long)n, n ? 100.0 * hi / n : 0.0);
    } else if (ch == 'h') {
      // Diagnostyka okablowania: szukamy pinu, do którego naprawdę wpięto sygnał serwa.
      // Pin nr k (1..N) dostaje k ruchów 0°→90°→0°, więc liczba ruchów = pozycja na liście.
      // Pomijamy piny niebezpieczne na S3: strapping (0,3,45,46), USB (19,20), flash/PSRAM (26–37), UART0 (43,44) i LED (4).
      static const int HUNT[] = {18, 17, 8, 16, 15, 5, 6, 7, 9};
      const int n = sizeof(HUNT) / sizeof(HUNT[0]);
      int si = firstOfKind(K_SERVO);
      if (si >= 0 && outs[si].servoAttached) { ledcDetach(outs[si].gpio); outs[si].servoAttached = false; }
      Serial.println("[hunt] start — policz ruchy serwa; liczba ruchów = pozycja pinu na liście");
      for (int k = 0; k < n; k++) {
        int pin = HUNT[k];
        if (!ledcAttach(pin, sgc::SERVO_FREQ_HZ, sgc::SERVO_RES_BITS)) { Serial.printf("[hunt] %d. gpio=%d attach FAILED\n", k + 1, pin); continue; }
        Serial.printf("[hunt] %d. gpio=%d -> %d ruch(y)\n", k + 1, pin, k + 1);
        ledcWrite(pin, sgc::servoDuty(0));
        delay(300);
        for (int w = 0; w <= k; w++) {
          ledcWrite(pin, sgc::servoDuty(90)); delay(450); esp_task_wdt_reset();
          ledcWrite(pin, sgc::servoDuty(0));  delay(450); esp_task_wdt_reset();
        }
        ledcDetach(pin);
        pinMode(pin, INPUT);  // wysoka impedancja — nic nie steruje przewodem poza testem
        delay(1500);
        esp_task_wdt_reset();
      }
      if (si >= 0) initOutput(outs[si], false);  // przywróć prawdziwą konfigurację serwa (zamknięte)
      Serial.println("[hunt] koniec");
      forceHeartbeat = true;
    } else if (ch == 'r') {
      Serial.println("[local] restart");
      delay(100);
      ESP.restart();
    }
  }
}

// ======================================================================================
// Wi-Fi
// ======================================================================================

void serviceWifi() {
  bool up = WiFi.status() == WL_CONNECTED;
  if (up && !wifiWasConnected) {
    Serial.printf("[wifi] connected ip=%s rssi=%d\n", WiFi.localIP().toString().c_str(), WiFi.RSSI());
    needConfig = true;  // po każdym połączeniu odśwież konfigurację
    lastHeartbeat = millis() - HEARTBEAT_MS;  // heartbeat od razu
    pollBackoffMs = POLL_MS;
  } else if (!up && wifiWasConnected) {
    Serial.println("[wifi] DISCONNECTED — wyjścia zachowują ostatni stan, komendy wstrzymane");
    lastWifiBegin = millis();
  }
  wifiWasConnected = up;
  if (!up && sgc::elapsed(millis(), lastWifiBegin, WIFI_RETRY_MS)) {
    lastWifiBegin = millis();
    Serial.printf("[wifi] connecting to \"%s\"...\n", WIFI_SSID);
    WiFi.disconnect();
    WiFi.begin(WIFI_SSID, WIFI_PASS);
  }
}

// ======================================================================================
// setup / loop
// ======================================================================================

void setup() {
  // 1) Stan bezpieczny ZANIM cokolwiek innego: LED wyłączony (pełna konfiguracja niżej ustawi serwo).
  pinMode(DEFAULT_LED_GPIO, OUTPUT);
  digitalWrite(DEFAULT_LED_GPIO, LOW);

  Serial.begin(115200);
  delay(300);
  useTls = strncmp(BACKEND_URL, "https://", 8) == 0;

  // 2) Watchdog: zawieszone HTTP / Wi-Fi → restart do stanu bezpiecznego.
  esp_task_wdt_config_t wdt = {.timeout_ms = WDT_TIMEOUT_MS, .idle_core_mask = 0, .trigger_panic = true};
  esp_task_wdt_reconfigure(&wdt);
  esp_task_wdt_add(NULL);

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.setSleep(false);  // niższe opóźnienia odpytywania

  Serial.println();
  Serial.println("==================================================");
  Serial.printf(" SPORTGRID CONTROL %s\n", FW_VERSION);
  // MAC z eFuse — WiFi.macAddress() zwraca zera, dopóki radio nie wystartuje.
  uint64_t efuseMac = ESP.getEfuseMac();
  Serial.printf(" chip=%s rev=%d mac=%02X:%02X:%02X:%02X:%02X:%02X\n", ESP.getChipModel(), ESP.getChipRevision(),
                (uint8_t)(efuseMac), (uint8_t)(efuseMac >> 8), (uint8_t)(efuseMac >> 16),
                (uint8_t)(efuseMac >> 24), (uint8_t)(efuseMac >> 32), (uint8_t)(efuseMac >> 40));
  Serial.printf(" device=%s backend=%s\n", DEVICE_ID, BACKEND_URL);  // token NIGDY nie jest wypisywany
  Serial.println(" serial: s=status l=LED toggle v=servo test r=reboot");
  Serial.println("==================================================");
  if (CHIP == sgc::Chip::OTHER) Serial.println("[boot] UWAGA: nieznany układ — żaden GPIO nie jest dozwolony");

  // 3) NVS: pierścień deduplikacji, zaległy ACK, kopia ostatniej konfiguracji.
  nvs.begin("sgctl", false);
  loadRing();

  // 3a) Przyczyna resetu. Seria resetów brownout = serwo ciągnie za dużo prądu (zasilane z 3V3 / słaby USB).
  esp_reset_reason_t rr = esp_reset_reason();
  int brownouts = rr == ESP_RST_BROWNOUT ? nvs.getInt("bo", 0) + 1 : 0;
  nvs.putInt("bo", brownouts);
  Serial.printf("[boot] reset reason=%d%s\n", (int)rr, rr == ESP_RST_BROWNOUT ? " (BROWNOUT — spadek napięcia!)" : "");
  if (rr == ESP_RST_BROWNOUT)
    Serial.println("[boot] !!! BROWNOUT: serwo SG90 zasilaj z 5V (VIN/USB), NIGDY z 3V3; wspólne GND; kondensator 470uF przy serwie !!!");
  servoInhibited = brownouts >= BROWNOUT_INHIBIT_AFTER;

  // 4) Wyjścia: konfiguracja z NVS (ostatnia z backendu) albo domyślne z config.h. Wszystko w stanie bezpiecznym.
  String cached = nvs.getString("cfg", "");
  bool applied = false;
  if (cached.length()) {
    JsonDocument doc;
    if (!deserializeJson(doc, cached)) applied = applyOutputs(doc["outputs"].as<JsonArrayConst>(), doc["configVersion"] | "");
    if (applied) Serial.println("[boot] konfiguracja z NVS");
  }
  if (!applied) applyDefaults();

  if (useTls) {
#ifdef ROOT_CA_PEM
    tlsClient.setCACert(ROOT_CA_PEM);
#else
    tlsClient.setInsecure();
    Serial.println("[tls] !!! UWAGA: https BEZ weryfikacji certyfikatu (brak ROOT_CA_PEM) — tylko do testów !!!");
#endif
  }

  if (nvs.getString("pid", "").length()) Serial.println("[boot] jest zaległy ACK — zostanie wysłany po połączeniu");

  // Diagnostyka: ESP32 widzi TYLKO 2,4 GHz. Jednorazowy skan przy starcie pokazuje, czy nasza sieć
  // ma nadajnik 2,4 GHz (laptop może być połączony z tą samą nazwą na 5 GHz). ~2–3 s, mieści się w watchdogu.
  WiFi.mode(WIFI_STA);
  int found = WiFi.scanNetworks(false, false);
  bool ssidSeen = false;
  Serial.printf("[wifi] skan 2,4 GHz: %d sieci\n", found < 0 ? 0 : found);
  for (int i = 0; i < found && i < 15; i++) {
    bool ours = WiFi.SSID(i) == WIFI_SSID;
    ssidSeen |= ours;
    Serial.printf("[wifi]   %s\"%s\" rssi=%d ch=%d\n", ours ? "* " : "  ", WiFi.SSID(i).c_str(), WiFi.RSSI(i), WiFi.channel(i));
  }
  if (found >= 0 && !ssidSeen) Serial.printf("[wifi] !!! \"%s\" niewidoczna na 2,4 GHz — użyj hotspotu 2,4 GHz albo innej sieci\n", WIFI_SSID);
  WiFi.scanDelete();

  Serial.printf("[wifi] connecting to \"%s\"...\n", WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  lastWifiBegin = millis();
}

void loop() {
  esp_task_wdt_reset();
  if (!brownoutCleared && millis() > BROWNOUT_CLEAR_AFTER_MS) {
    brownoutCleared = true;
    if (nvs.getInt("bo", 0) != 0) nvs.putInt("bo", 0);
  }
  handleSerial();
  serviceServos();
  serviceWifi();
  if (WiFi.status() != WL_CONNECTED) {
    delay(50);
    return;
  }

  uint32_t now = millis();
  if (needConfig && sgc::elapsed(now, lastConfigTry, lastConfigTry == 0 ? 0 : CONFIG_RETRY_MS)) {
    fetchConfig();
    esp_task_wdt_reset();
  }
  if (forceHeartbeat || sgc::elapsed(millis(), lastHeartbeat, HEARTBEAT_MS)) {
    forceHeartbeat = false;
    lastHeartbeat = millis();
    heartbeat();
    esp_task_wdt_reset();
  }
  if (sgc::elapsed(millis(), lastPoll, pollBackoffMs)) {
    lastPoll = millis();
    bool ok = pollOnce();
    pollBackoffMs = sgc::nextBackoff(pollBackoffMs, ok, POLL_MS, MAX_BACKOFF_MS);
  }
  serviceServos();
  delay(10);
}
