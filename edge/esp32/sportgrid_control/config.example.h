// SPORTGRID CONTROL — konfiguracja płytki. Skopiuj do config.h (jest w .gitignore) i uzupełnij.
// NIGDY nie commituj config.h — zawiera hasło Wi-Fi i token urządzenia.
// Tylko niskie napięcie: LED + rezystor i serwo SG90 z 5 V USB. Nigdy sieć 230 V.
#pragma once

// --- Wi-Fi (ESP32 obsługuje TYLKO 2,4 GHz) ---
#define WIFI_SSID "nazwa-sieci-2.4GHz"
#define WIFI_PASS "haslo-wifi"

// --- backend ---
// http:// = demo w sieci LAN (IP laptopa z `ipconfig`, port serwera Next, np. 3100).
// https:// = produkcja; podaj ROOT_CA_PEM, inaczej połączenie bez weryfikacji certyfikatu (głośne ostrzeżenie w logu).
// Bez ukośnika na końcu.
#define BACKEND_URL "http://192.168.0.233:3100"

// --- tożsamość urządzenia: z formularza „Zarejestruj ESP32” w panelu operatora ---
#define DEVICE_ID "dev-esp32-hall-01"
#define DEVICE_TOKEN "paste-one-time-token"

// Opcjonalnie dla https:// — certyfikat CA (PEM) serwera:
// #define ROOT_CA_PEM "-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----\n"

// --- wartości domyślne do pierwszego startu (zanim płytka pobierze /config z backendu) ---
// Po pobraniu konfiguracji obowiązują GPIO z bazy (edytowalne w panelu) — zapisywane w NVS.
#define DEFAULT_LED_GPIO 4
#define DEFAULT_SERVO_GPIO 18
#define SERVO_CLOSED_DEG 0
#define SERVO_OPEN_DEG 90
