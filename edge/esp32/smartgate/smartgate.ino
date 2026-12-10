// SPORTGRID SmartGate — firmware demonstracyjny ESP32 dla device API (adapter HTTP_POLL).
// Logika 1:1 z packages/device-sim/src/device.ts (testowanym z backendem). PROTOTYP — nie certyfikowany system kontroli dostępu.
//
// Gwarancje:
//  - stan bezpieczny (wykonawczy nieaktywny) od pierwszej instrukcji po starcie/restarcie,
//  - impuls najwyżej raz na commandId: ID zapisywane w NVS PRZED impulsem (restart nie powtarza),
//  - ważność komendy wg zegara SERWERA (expiresAt − serverNow) + lokalny deadline od wysłania zapytania,
//  - brak sieci / nieczytelna odpowiedź / brak pewności aktualności → brak impulsu,
//  - ACK idempotentny, zaległy ACK ponawiany bez ponownego impulsu (NVS),
//  - HTTPS z weryfikacją certyfikatu CA (brak setInsecure), token per urządzenie,
//  - watchdog sprzętowy, timeouty HTTP, backoff, logi bez tokenu.
// Wymaga: Arduino core for ESP32 3.x. Bez zewnętrznych bibliotek.

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <esp_task_wdt.h>
#include "config.h"
#include "gate_logic.h"

static const char* FW_VERSION = "esp32-0.2.0";
static const uint32_t MAX_PULSE_MS = 2000;
static const int SEEN_SLOTS = 16;

Preferences nvs;
WiFiClientSecure tls;
uint32_t lastPoll = 0, lastHeartbeat = 0, backoffMs = POLL_MS;

// ---------- element wykonawczy i czujnik ----------
inline void actuatorWrite(bool active) {
  digitalWrite(ACTUATOR_PIN, (active == (ACTUATOR_ACTIVE_HIGH != 0)) ? HIGH : LOW);
}

const char* doorState() {
#if DOOR_SENSOR_PIN >= 0
  return digitalRead(DOOR_SENSOR_PIN) == DOOR_SENSOR_CLOSED_LEVEL ? "CLOSED" : "OPEN";
#else
  return "UNKNOWN";
#endif
}

void pulse() {
  uint32_t ms = PULSE_MS > MAX_PULSE_MS ? MAX_PULSE_MS : PULSE_MS;
  actuatorWrite(true);
  delay(ms);
  actuatorWrite(false);
}

// ---------- NVS: deduplikacja i zaległy ACK ----------
bool seen(const char* id) {
  char key[8];
  for (int i = 0; i < SEEN_SLOTS; i++) {
    snprintf(key, sizeof(key), "s%d", i);
    if (nvs.getString(key, "") == id) return true;
  }
  return false;
}

void markSeen(const char* id) {
  int idx = nvs.getInt("sidx", 0) % SEEN_SLOTS;
  char key[8];
  snprintf(key, sizeof(key), "s%d", idx);
  nvs.putString(key, id);
  nvs.putInt("sidx", (idx + 1) % SEEN_SLOTS);
}

void setPendingAck(const char* id, const char* result, const char* reason) {
  nvs.putString("pid", id);
  nvs.putString("pres", result);
  nvs.putString("prsn", reason);
  // wynik ostatnich komend do ponownego ACK przy duplikacie
  nvs.putString("lid", id);
  nvs.putString("lres", result);
  nvs.putString("lrsn", reason);
}

void clearPendingAck() { nvs.remove("pid"); }

// ---------- HTTP ----------
String apiUrl(const String& path) { return String("https://") + API_HOST + ":" + API_PORT + "/api/v1/devices/" + DEVICE_ID + path; }

int httpCall(const char* method, const String& path, const String& body, String& response) {
  if (WiFi.status() != WL_CONNECTED) return -1;
  HTTPClient http;
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.setConnectTimeout(HTTP_TIMEOUT_MS);
  if (!http.begin(tls, apiUrl(path))) return -1;
  http.addHeader("Authorization", String("Bearer ") + DEVICE_TOKEN);
  if (body.length()) http.addHeader("Content-Type", "application/json");
  int code = strcmp(method, "GET") == 0 ? http.GET() : http.POST(body);
  if (code > 0) response = http.getString();
  http.end();
  return code;  // <0 = błąd sieci/TLS
}

/** true = serwer przyjął (2xx) lub odrzucił definitywnie (4xx poza 429) — nie ponawiamy. */
bool sendAck(const char* id, const char* result, const char* reason) {
  String body = String("{\"result\":\"") + result + "\"";
  if (strcmp(result, "SUCCESS") == 0) {
#if DOOR_SENSOR_PIN >= 0
    body += String(",\"doorState\":\"") + doorState() + "\"";
#endif
  } else if (reason && *reason) {
    body += String(",\"reason\":\"") + reason + "\"";
  }
  body += "}";
  String resp;
  int code = httpCall("POST", String("/commands/") + id + "/ack", body, resp);
  Serial.printf("[ack] %s result=%s http=%d\n", id, result, code);
  if (code >= 200 && code < 300) return true;
  if (code >= 400 && code < 500 && code != 429) return true;  // np. 410 po TTL — nie ponawiamy w nieskończoność
  return false;
}

void flushPendingAck() {
  String id = nvs.getString("pid", "");
  if (!id.length()) return;
  if (sendAck(id.c_str(), nvs.getString("pres", "FAILURE").c_str(), nvs.getString("prsn", "").c_str())) clearPendingAck();
}

void rejectCommand(const char* id, gate::Verdict v) {
  const char* reason = gate::verdictReason(v);
  setPendingAck(id, "FAILURE", reason);
  Serial.printf("[cmd] %s rejected: %s\n", id, reason);
  if (sendAck(id, "FAILURE", reason)) clearPendingAck();
}

// ---------- jeden cykl odpytywania ----------
bool pollOnce() {
  flushPendingAck();
  String resp;
  uint32_t sentAt = millis();
  int code = httpCall("GET", "/commands/next", "", resp);
  if (code < 0) {
    Serial.printf("[poll] network error %d — no pulse\n", code);
    return false;
  }
  if (code == 401 || code == 403) {
    Serial.printf("[poll] auth error http=%d — check DEVICE_ID/token provisioning\n", code);
    return false;
  }
  if (code != 200) {
    Serial.printf("[poll] http=%d\n", code);
    return false;
  }

  const char* body = resp.c_str();
  const char *ob = nullptr, *oe = nullptr;
  bool isNull = false;
  char serverNow[40];
  if (!gate::jsonString(body, body + resp.length(), "serverNow", serverNow, sizeof(serverNow)) || !gate::jsonObject(body, "command", ob, oe, isNull)) {
    Serial.println("[poll] unreadable response — no pulse");
    return false;
  }
  if (isNull) return true;

  char id[72], type[24], expiresAt[40];
  if (!gate::jsonString(ob, oe, "id", id, sizeof(id)) || !gate::validCommandId(id)) {
    Serial.println("[poll] invalid command id — ignored, no pulse");
    return false;
  }
  if (!gate::jsonString(ob, oe, "type", type, sizeof(type)) || !gate::jsonString(ob, oe, "expiresAt", expiresAt, sizeof(expiresAt))) {
    rejectCommand(id, gate::Verdict::INVALID_TIMESTAMP);
    return true;
  }

  if (seen(id)) {
    // Duplikat (np. ACK zgubiony) — tylko ponów ACK z zapisanym wynikiem, bez impulsu.
    bool known = nvs.getString("lid", "") == id;
    Serial.printf("[cmd] %s duplicate — re-ACK only\n", id);
    sendAck(id, known ? nvs.getString("lres", "FAILURE").c_str() : "FAILURE", known ? nvs.getString("lrsn", "").c_str() : "DUPLICATE_UNKNOWN_RESULT");
    return true;
  }
  markSeen(id);  // trwale PRZED jakąkolwiek akcją

  uint32_t deadline = 0;
  gate::Verdict v = gate::evaluate(type, expiresAt, serverNow, sentAt, MAX_TTL_MS, deadline);
  if (v != gate::Verdict::EXECUTE) {
    rejectCommand(id, v);
    return true;
  }
  if (!gate::beforeDeadline(millis(), deadline, TTL_SAFETY_MS)) {
    rejectCommand(id, gate::Verdict::EXPIRED);
    return true;
  }

  pulse();
  setPendingAck(id, "SUCCESS", "");
  Serial.printf("[cmd] %s executed (door=%s)\n", id, doorState());
  if (sendAck(id, "SUCCESS", "")) clearPendingAck();
  return true;
}

void heartbeat() {
  String body = String("{\"doorState\":\"") + doorState() + "\",\"firmwareVersion\":\"" + FW_VERSION + "\"}";
  String resp;
  int code = httpCall("POST", "/heartbeat", body, resp);
  Serial.printf("[hb] http=%d\n", code);
}

// ---------- start ----------
void setup() {
  // 1) stan bezpieczny przed czymkolwiek innym
  pinMode(ACTUATOR_PIN, OUTPUT);
  actuatorWrite(false);
#if DOOR_SENSOR_PIN >= 0
  pinMode(DOOR_SENSOR_PIN, INPUT_PULLUP);
#endif
  Serial.begin(115200);
  Serial.printf("\nSPORTGRID SmartGate %s — device %s (PROTOTYP DEMO)\n", FW_VERSION, DEVICE_ID);
#if defined(HW_SELFTEST_BLINK) && HW_SELFTEST_BLINK
  // Etap 1: weryfikacja pinu/polaryzacji na diodzie LED, zanim urządzenie w ogóle połączy się z siecią.
  Serial.println("[selftest] 3 blinks on ACTUATOR_PIN (LED only!)");
  for (int i = 0; i < 3; i++) {
    actuatorWrite(true);
    delay(150);
    actuatorWrite(false);
    delay(350);
  }
#endif

  // 2) watchdog sprzętowy
  esp_task_wdt_config_t wdt = {.timeout_ms = WATCHDOG_TIMEOUT_S * 1000, .idle_core_mask = 0, .trigger_panic = true};
  esp_task_wdt_reconfigure(&wdt);
  esp_task_wdt_add(NULL);

  nvs.begin("sgate", false);
  tls.setCACert(ROOT_CA_PEM);  // weryfikacja certyfikatu serwera — zawsze
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
}

void loop() {
  esp_task_wdt_reset();
  uint32_t now = millis();
  if (WiFi.status() != WL_CONNECTED) {
    // brak sieci: żadnych impulsów; WiFi łączy się ponownie samo
    delay(200);
    return;
  }
  if (now - lastHeartbeat >= HEARTBEAT_MS) {
    lastHeartbeat = now;
    heartbeat();
  }
  if (now - lastPoll >= backoffMs) {
    lastPoll = millis();
    bool ok = pollOnce();
    backoffMs = ok ? POLL_MS : (backoffMs * 2 > 10000 ? 10000 : backoffMs * 2);
  }
  delay(20);
}
