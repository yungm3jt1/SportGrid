# @sportgrid/device-sim — SmartGate Simulator

**SYMULACJA** urządzenia dostępowego (zamek/furtka/kołowrót) jako osobny proces, klient device API z kontraktu v1. Aplikacja działa bez ESP32; fizyczny demonstrator jest opcjonalny.

## Szybki start (bez backendu — atrapa device API)

```bash
export SIM_DEVICE_ID=dev-pitch-01-gate
export SIM_DEVICE_TOKEN=$(node -e "console.log(crypto.randomUUID())")   # nie commitować
npm run mock-api &                                   # ATRAPA na http://127.0.0.1:4010 (tylko ścieżki urządzeń + uproszczony unlock)
SIM_API_BASE_URL=http://127.0.0.1:4010 npm start
curl -X POST http://127.0.0.1:4010/api/v1/access/unlock -H "content-type: application/json" \
  -d '{"bookingId":"bk-demo","deviceId":"dev-pitch-01-gate","requestId":"r1"}'
```

Z prawdziwym backendem: `SIM_API_BASE_URL=http://localhost:3000` i token urządzenia z seeda/provisioningu (Agent 2). Atrapa nie sprawdza rezerwacji — to robi backend.

## Konfiguracja (env)

| Zmienna | Domyślnie | Opis |
|---|---|---|
| `SIM_API_BASE_URL` | — | HTTPS wymagany poza localhost. Weryfikacja TLS zawsze włączona; własne CA → `NODE_EXTRA_CA_CERTS`. |
| `SIM_DEVICE_ID`, `SIM_DEVICE_TOKEN` | — | Token per urządzenie, tylko z env; nie jest logowany. |
| `SIM_POLL_MS` / `SIM_HEARTBEAT_MS` | 1000 / 5000 | Odpytywanie `commands/next` i heartbeat. Backoff do 10 s przy błędach sieci. |
| `SIM_STATE_FILE` | `.sim-state/<id>.json` | Trwała deduplikacja i zaległe ACK (przeżywa restart). |
| `SIM_NO_SENSOR` | — | Bez czujnika: ACK potwierdza impuls, bez `doorState`. |
| `SIM_FAULTS` | — | `networkDropRate=0.2,actuatorFailureRate=0.1,processingDelayMs=2000,lowBattery,duplicateDelivery,offline` |
| `SIM_SEED` | 1 | Deterministyczne awarie losowe. |

Klawisze w terminalu: `o` offline, `b` niska bateria, `d` duplikat komendy, `f` awaria elementu wykonawczego, `q` wyjście.

## Gwarancje bezpieczeństwa

- Impuls **najwyżej raz** na `commandId`: ID zapisywane trwale przed impulsem; duplikat/restart → tylko ponowny ACK z zapisanym wynikiem.
- Ważność komendy liczona **zegarem serwera** (`expiresAt − serverNow`) i lokalnym zegarem monotonicznym od momentu wysłania zapytania; margines 500 ms; TTL > 60 s odrzucany; nieznany typ odrzucany.
- Brak sieci → brak impulsu. Zaległy ACK ponawiany bez ponownego impulsu; definitywne 4xx kończy ponawianie.
- ACK `SUCCESS` = wykonany impuls. `doorState` wysyłany tylko z czujnikiem — to odrębna informacja.
- Logi JSON zawierają ID i statusy, nigdy tokenów ani kodów.
- Atrapa device API: tokeny przechowywane jako hash SHA-256, porównanie stałoczasowe, 503 `DEVICE_OFFLINE` przy braku heartbeat — UI nie może pokazać fałszywego sukcesu.

## Testy

`npm test` — 21 testów: ważna komenda, z/bez czujnika, wygaśnięcie wg zegara serwera, opóźnienie > TTL, zbyt długi TTL, nieznany typ, awaria wykonawczego, utrata sieci, zgubiony ACK, duplikat, restart z trwałym stanem, odrzucony ACK, offline, niska bateria, brak tokenu w logach, oraz pełny przebieg HTTP na atrapie (offline 503 → heartbeat → unlock 202 → poll → ACK → ACKED, idempotentny requestId, wygaśnięcie po stronie serwera, zły token 401, wymóg HTTPS).

## ESP32

Firmware (`edge/esp32/`) — dopiero po potwierdzeniu fizycznego zestawu (model płytki, typ i napięcie/prąd elementu wykonawczego, driver, zasilanie, czujnik). Logika ma być 1:1 z `src/device.ts`. Element wykonawczy nigdy bezpośrednio z GPIO; tylko stanowisko demo, nie drzwi szkoły ani droga ewakuacyjna.
