// Skopiuj do config.h (gitignored) i uzupełnij. NIGDY nie commituj config.h — zawiera token urządzenia.
//
// !!! PRZED PODŁĄCZENIEM SPRZĘTU potwierdź z zespołem (README.md → „Lista kontrolna sprzętu”):
//     model płytki, element wykonawczy (typ, napięcie, prąd), driver (tranzystor/MOSFET/moduł przekaźnika z optoizolacją),
//     dioda zabezpieczająca dla obciążeń indukcyjnych, osobne zasilanie wykonawczego, wspólna masa, czujnik drzwi.
//     Element wykonawczy NIGDY bezpośrednio z GPIO. Tylko stanowisko demo — nie drzwi szkoły ani droga ewakuacyjna.
#pragma once

// --- sieć (izolowana sieć demo) ---
#define WIFI_SSID "sportgrid-demo"
#define WIFI_PASS "change-me"

// --- API (HTTPS z weryfikacją certyfikatu — brak trybu niezabezpieczonego) ---
#define API_HOST "sportgrid-demo.local"  // musi zgadzać się z CN/SAN certyfikatu serwera
#define API_PORT 443
#define DEVICE_ID "dev-hall-01-entrance"  // urządzenie z adapterem HTTP_POLL w seedzie
#define DEVICE_TOKEN "paste-device-token-from-provisioning"  // z .secrets/device-tokens.json, tylko lokalnie

// Certyfikat CA (PEM), którym podpisano certyfikat serwera demo.
static const char ROOT_CA_PEM[] = R"PEM(
-----BEGIN CERTIFICATE-----
...wklej certyfikat CA sieci demo...
-----END CERTIFICATE-----
)PEM";

// --- piny: WARTOŚCI DO POTWIERDZENIA po sprawdzeniu płytki ---
// Domyślnie: wbudowana dioda (GPIO2 na wielu DevKit ESP32) jako bezpieczny „element wykonawczy” do pierwszego testu.
#define ACTUATOR_PIN 2
#define ACTUATOR_ACTIVE_HIGH 1      // 1: HIGH = aktywny; dla wielu modułów przekaźnika aktywny jest LOW → 0
#define DOOR_SENSOR_PIN -1          // -1 = brak czujnika (ACK potwierdza tylko impuls); np. kontaktron na GPIO z INPUT_PULLUP
#define DOOR_SENSOR_CLOSED_LEVEL 0  // poziom pinu, gdy drzwi ZAMKNIĘTE (kontaktron do GND → 0)

// --- czasy ---
#define PULSE_MS 800             // długość impulsu (twardy limit w kodzie: 2000 ms)
#define POLL_MS 1000             // odpytywanie commands/next
#define HEARTBEAT_MS 5000
#define HTTP_TIMEOUT_MS 4000
#define MAX_TTL_MS 60000         // komendy o dłuższym TTL są odrzucane
#define TTL_SAFETY_MS 500        // nie zaczynamy impulsu tuż przed wygaśnięciem
#define WATCHDOG_TIMEOUT_S 30

// --- etap 1 walidacji: 1 = po starcie 3 krótkie mrugnięcia elementem wykonawczym (sprawdzenie pinu i polaryzacji)
//     PRZED połączeniem z siecią. Używać tylko z diodą LED. Dla właściwego elementu wykonawczego ustaw 0.
#define HW_SELFTEST_BLINK 1
