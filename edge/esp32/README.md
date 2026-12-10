# SmartGate — firmware ESP32 (prototyp demonstracyjny)

Klient device API (`HTTP_POLL`): odpytuje `GET /devices/:id/commands/next`, wysyła heartbeat i ACK. Logika jest 1:1 z symulatorem `packages/device-sim` (przetestowanym z prawdziwym backendem). **Aplikacja nie wymaga ESP32** — symulator i adapter `VIRTUAL` wystarczą do demo.

> To prototyp na stanowisko demo, nie certyfikowany system kontroli dostępu. Nie podłączać do drzwi szkoły ani drogi ewakuacyjnej. Wyjście zawsze niezależne od aplikacji.

## Status weryfikacji (uczciwie)

| Co | Stan |
|---|---|
| Kompilacja `smartgate` dla `esp32:esp32:esp32` (ESP32 Dev Module, core 3.3.12) | ✅ (78% flash, 14% RAM) |
| Kompilacja samotestu `gate_logic_test` | ✅ |
| Uruchomienie na płytce, Wi‑Fi, TLS, impuls | ❌ **nie wykonano** — sprzęt niepotwierdzony |
| Logika (TTL, duplikaty, restart, utrata sieci, ACK) | ✅ w symulatorze z backendem (`npm run test:integration -w @sportgrid/device-sim`) |

## Lista kontrolna sprzętu — do potwierdzenia z zespołem PRZED podłączeniem

1. **Płytka**: dokładny model (np. ESP32‑DevKitC WROOM‑32, ESP32‑S3, ESP32‑C3?) → FQBN do kompilacji i numery pinów.
2. **Element wykonawczy**: co to jest (dioda, serwo, elektrozaczep, przekaźnik?), napięcie i prąd znamionowy.
3. **Driver**: MOSFET logiczny / tranzystor / moduł przekaźnika z optoizolacją; czy aktywny stanem HIGH czy LOW (`ACTUATOR_ACTIVE_HIGH`).
4. **Zasilanie**: osobne dla elementu wykonawczego, wspólna masa z ESP32; dla cewek/elektrozaczepów **dioda zabezpieczająca**.
5. **Czujnik drzwi**: czy jest (kontaktron?), pin i poziom „zamknięte”. Bez czujnika ACK potwierdza tylko impuls.
6. **Sieć demo**: SSID izolowanej sieci, nazwa hosta API zgodna z certyfikatem, certyfikat CA (bez wyłączania TLS).
7. **Zgoda organizatora** na pokaz fizyczny.

Zasady: element wykonawczy **nigdy bezpośrednio z GPIO** (GPIO ESP32 to 3,3 V i kilkanaście mA). Pierwszy test — wbudowana dioda (`ACTUATOR_PIN 2` na wielu DevKit; do potwierdzenia).

## Konfiguracja i wgranie

```bash
cp smartgate/config.example.h smartgate/config.h   # config.h jest w .gitignore — zawiera token
# uzupełnij: Wi‑Fi, API_HOST (zgodny z certyfikatem), DEVICE_ID, DEVICE_TOKEN (z .secrets/device-tokens.json), ROOT_CA_PEM, piny
arduino-cli compile --fqbn esp32:esp32:esp32 smartgate
arduino-cli upload  --fqbn esp32:esp32:esp32 -p COM? smartgate
arduino-cli monitor -p COM? -c baudrate=115200
```

Backend: urządzenie musi mieć adapter `HTTP_POLL` (`SEED_HTTP_POLL_DEVICES=...` przy seedzie, Agent 2). Najpierw samotest: wgraj `gate_logic_test` → oczekiwane `ALL PASS`.

## Zachowanie

- **Start/restart**: wykonawczy ustawiony w stan nieaktywny jako pierwsza instrukcja; watchdog 30 s.
- **Komenda**: ID zapisywane w NVS **przed** impulsem (bufor 16 ostatnich) → restart lub ponowne dostarczenie nie daje drugiego impulsu, tylko ponowny ACK z zapisanym wynikiem.
- **TTL**: `expiresAt − serverNow` z odpowiedzi serwera (zegar płytki nieistotny); lokalny deadline od wysłania zapytania; margines 500 ms; TTL > 60 s lub nieznany typ → ACK `FAILURE` bez impulsu.
- **Impuls**: `PULSE_MS` (twardy limit 2 s), potem stan nieaktywny.
- **ACK**: `SUCCESS` (+ `doorState` tylko z czujnikiem) lub `FAILURE` z powodem; zaległy ACK w NVS ponawiany; definitywne 4xx (np. 410 po TTL) kończy ponawianie.
- **Sieć**: brak Wi‑Fi / błąd TLS / timeout / nieczytelna odpowiedź → brak impulsu, backoff do 10 s. 401/403 → log błędu provisioningu.
- **Logi** (Serial): ID komend i statusy, nigdy token.
