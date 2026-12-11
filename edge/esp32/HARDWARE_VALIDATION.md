# Walidacja sprzętu SmartGate (ESP32) — procedura

> Status: **NIE WYKONANO.** Brak potwierdzonej specyfikacji sprzętu i brak podłączonej płytki (10.12.2026: `arduino-cli board list` → „No boards found”). Wyniki poniżej uzupełnić dopiero po rzeczywistym teście. Symulator (`packages/device-sim`) pozostaje planem B na demo.

## 0. Potwierdzenie z zespołem (blokuje etap 2)

| Pozycja | Wartość (uzupełnia zespół) |
|---|---|
| Płytka (dokładny model, np. ESP32‑DevKitC WROOM‑32 / ESP32‑S3 / ESP32‑C3) | |
| FQBN do kompilacji (`esp32:esp32:esp32`, `esp32:esp32:esp32s3`, …) | |
| Wbudowana dioda: pin GPIO (DevKit WROOM często GPIO2; S3/C3 bywa dioda RGB WS2812 — wtedy użyć zewnętrznej diody + rezystor 220–330 Ω) | |
| Element wykonawczy (dioda / serwo / przekaźnik / elektrozaczep), napięcie i prąd | |
| Driver (MOSFET logiczny / tranzystor / moduł przekaźnika z optoizolacją), aktywny HIGH czy LOW | |
| Zasilanie wykonawczego (osobne, wspólna masa), dioda zabezpieczająca dla cewek | |
| Czujnik drzwi (kontaktron?) — pin, poziom „zamknięte” | |
| Sieć demo: SSID, host API zgodny z certyfikatem, certyfikat CA | |
| Zgoda organizatora na pokaz fizyczny | |

Zasady: element wykonawczy **nigdy bezpośrednio z GPIO**; tylko stanowisko demo; nie drzwi szkoły ani droga ewakuacyjna.

## 1. Przygotowanie (komputer)

```powershell
$CLI = "$env:LOCALAPPDATA\Programs\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe"   # dołączone do Arduino IDE
& $CLI core list                       # wymagany esp32:esp32 (zainstalowany: 3.3.12)
& $CLI board list                      # po podłączeniu płytki: port COMx i (często) rozpoznany model
```

Backend: urządzenie musi mieć adapter `HTTP_POLL` — np. `dev-hall-02-entrance` (domyślnie w seedzie) lub `SEED_HTTP_POLL_DEVICES=...` przy `npm run db:seed`. Token: `.secrets/device-tokens.json` (nie commitować, nie wklejać do czatu).

## 2. Etap 1 — samotest logiki i dioda LED (bez elementu wykonawczego)

```powershell
cd edge/esp32
& $CLI compile --fqbn <FQBN> gate_logic_test
& $CLI upload  --fqbn <FQBN> -p COMx gate_logic_test
& $CLI monitor -p COMx -c baudrate=115200          # oczekiwane: "ALL PASS — 28/28"

copy smartgate\config.example.h smartgate\config.h  # config.h jest w .gitignore
# config.h: Wi‑Fi, API_HOST, DEVICE_ID, DEVICE_TOKEN, ROOT_CA_PEM, ACTUATOR_PIN = pin diody, HW_SELFTEST_BLINK 1
& $CLI compile --fqbn <FQBN> smartgate
& $CLI upload  --fqbn <FQBN> -p COMx smartgate
& $CLI monitor -p COMx -c baudrate=115200          # oczekiwane: 3 mrugnięcia selftestu, potem [hb] http=200
```

Walidacja z backendem (serwer z `DEMO_CLOCK_START` w oknie ważności biletu — `npm run demo:info`, scenariusz B):

```bash
node packages/device-sim/scripts/hw-validate.ts --base https://<host-demo> --device dev-hall-02-entrance \
     --user res-001 --booking <bookingId z demo:info> --out edge/esp32/results/led-<data>.json
```

Skrypt sprawdza automatycznie i pyta człowieka o to, co widać: H1 urządzenie online (heartbeat z tokenem), H2 odpytywanie bez tokenu → 401, H3 komenda → ACK (czas), H3v jeden impuls, H4/H4v ponowienie `requestId` bez drugiego impulsu, H5 stan drzwi (jeśli czujnik), H6 utrata sieci → 503/TTL i brak impulsu po powrocie, H7 restart → stan bezpieczny. Skrypt sprawdzono na sucho z symulatorem w roli płytki (`npm run test:integration -w @sportgrid/device-sim`).

## 3. Etap 2 — zatwierdzony element wykonawczy

Dopiero po pozytywnym etapie 1 i zatwierdzeniu połączeń z sekcji 0: `HW_SELFTEST_BLINK 0`, `ACTUATOR_PIN`/`ACTUATOR_ACTIVE_HIGH` wg drivera, `DOOR_SENSOR_PIN` jeśli jest czujnik; ten sam skrypt z `--out edge/esp32/results/actuator-<data>.json`. Przed włączeniem zasilania wykonawczego: sprawdzić multimetrem stan spoczynkowy pinu po starcie (wykonawczy nieaktywny).

## 4. Wyniki

| Krok | Etap 1 (LED) | Etap 2 (wykonawczy) |
|---|---|---|
| Samotest `gate_logic_test` | nie wykonano | — |
| H1 heartbeat / uwierzytelnione odpytywanie | nie wykonano | nie wykonano |
| H2 brak tokenu → 401 | nie wykonano | nie wykonano |
| H3 komenda → ACK (czas) | nie wykonano | nie wykonano |
| H3v jeden impuls | nie wykonano | nie wykonano |
| H4 duplikat bez impulsu | nie wykonano | nie wykonano |
| H5 stan drzwi | nie wykonano | nie wykonano |
| H6 utrata sieci / TTL | nie wykonano | nie wykonano |
| H7 restart → stan bezpieczny | nie wykonano | nie wykonano |

---

# SPORTGRID CONTROL `sgc-1.0.0` (LED GPIO 4 + SG90 GPIO 18): lista kontrolna

> Status: **DO WYKONANIA.** Kompilacja przeszła dla `esp32:esp32:esp32` i `esp32:esp32:esp32s3` (core 3.3.12, ArduinoJson 7.4.2).
> Płytka nie była podłączona (`arduino-cli board list` zwraca „No boards found”), więc żaden punkt poniżej nie został sprawdzony na sprzęcie.
> Wpisuj „OK” wyłącznie po rzeczywistym teście na płytce, z datą i fragmentem logu. Wynik emulatora (`npm run esp32:emu`) **nie** jest dowodem sprzętowym.

| # | Krok | Oczekiwany wynik | Wynik (data, log) |
|---|---|---|---|
| C0 | `npm run esp32:compile` | `OK: firmware skompilowany` dla esp32 i esp32s3 | OK (11.12.2026, kompilacja; bez sprzętu) |
| C1 | Start bez sieci | baner z FW, chipem i MAC, bez tokenu; LED zgaszony, serwo w pozycji 0° | do wykonania |
| C2 | Wi-Fi + `/config` | `[wifi] connected ip=…`, `[cfg] applied c-… led=4 servo=18` | do wykonania |
| C3 | Heartbeat | `[hb] 200 led=OFF servo=LOCKED`; panel: Online, ostatni heartbeat < 6 s | do wykonania |
| C4 | „Włącz” z panelu | `[cmd] … SET_OUTPUT led->ON gpio=4`, `[ack] … SUCCESS 200 status=ACKED`, dioda świeci; panel: „Potwierdzone przez ESP32” dopiero po ACK | do wykonania |
| C5 | „Wyłącz” | dioda gaśnie, ACKED, `level 0` | do wykonania |
| C6 | „Aktywuj serwo (zamek)” | serwo 0°→90°, po 3 s wraca do 0°, `[servo] returned closed`; ACKED; wpis w dzienniku | do wykonania |
| C7 | Duplikat (zablokuj ACK zaporą na chwilę, potem odblokuj) | `duplicate — re-ACK only`, serwo **nie** otwiera się drugi raz | do wykonania |
| C8 | Utrata Wi-Fi (wyłącz router lub hotspot) | `[wifi] DISCONNECTED`, LED zachowuje stan; panel Offline po 30 s; polecenie LED „Wygasło” | do wykonania |
| C9 | Restart (`r` albo przycisk EN) | LED zgaszony, serwo zamknięte, zaległy ACK wysłany po połączeniu | do wykonania |
| C10 | Zmiana GPIO LED w panelu (np. na 5) | `[cfg] applied c-… led=5`; GPIO 6 → `configError GPIO_NOT_ALLOWED:6` w panelu | do wykonania |
| C11 | Automatyzacja „Uruchom teraz (test)” | dioda gaśnie fizycznie; przebieg ACKED w „Historia wykonań” | do wykonania |
| C12 | Zasilanie serwa | brak `Brownout detector was triggered` przy 10 kolejnych impulsach | do wykonania |
