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

---

# SPORTGRID CONTROL (`sportgrid_control`): prawdziwy ESP32 z LED (oświetlenie) i SG90 (zamek)

Nowy firmware leży w `edge/esp32/sportgrid_control/` (wersja `sgc-1.0.0`). Stary `smartgate/` pozostaje bez zmian.

Jedna płytka ESP32 ma **kilka niezależnych wyjść**. Ich konfiguracja jest zapisana w bazie, a płytka pobiera ją z backendu (`GET /config`):

| Wyjście | Rodzaj | Domyślny GPIO | Rola w systemie |
|---|---|---|---|
| `led` | `LIGHT` | **4** | oświetlenie obiektu (dioda LED zastępuje lampy hali) |
| `servo` | `SERVO_ACCESS` | **18** | elektroniczny zamek: serwo SG90 obraca się o 90° na czas `pulseMs` i wraca |

> **Tylko niskie napięcie.** Używamy diody LED z rezystorem i serwa SG90 zasilanego z 5 V z USB.
> **Nigdy** nie podłączaj płytki do sieci 230 V, do przekaźników oświetlenia budynku ani do prawdziwych drzwi.
> To stanowisko demonstracyjne.

Płytka komunikuje się z backendem przez **HTTP polling** (bez MQTT). To ten sam mechanizm co dotąd, rozszerzony tak, że stare urządzenia dalej działają:

| Co | Jak często | Endpoint |
|---|---|---|
| konfiguracja wyjść | po połączeniu z siecią i po zmianie `configVersion` | `GET /api/v1/devices/:id/config` |
| heartbeat ze stanem pinów | co 5 s i od razu po każdej zmianie | `POST /api/v1/devices/:id/heartbeat` |
| pobranie polecenia | co 1 s; po błędach odstęp rośnie: 1 → 2 → 4 → 8 → 10 s | `GET /api/v1/devices/:id/commands/next?v=2` |
| potwierdzenie wykonania (ACK) | po wykonaniu polecenia i odczycie pinu | `POST /api/v1/devices/:id/commands/:commandId/ack` |

Każde żądanie płytki niesie nagłówek `Authorization: Bearer <DEVICE_TOKEN>`. Token jest przypisany do jednego `DEVICE_ID`.
Serwer przechowuje tylko skrót SHA-256 tokenu, a sam token widać **jeden raz**: przy rejestracji albo przy wygenerowaniu nowego.

## 1. Lista części

- płytka **ESP32 DevKit** (ESP32-WROOM-32 / DevKitC; ESP32-S3 też działa)
- dioda LED 5 mm, dowolny kolor
- rezystor **220–330 Ω**
- serwo **SG90** (micro servo, 3 przewody)
- opcjonalnie kondensator elektrolityczny **470–1000 µF, co najmniej 6,3 V** (stabilizuje zasilanie serwa)
- przewody połączeniowe (jumpery) i płytka stykowa
- kabel USB **z liniami danych** (sam kabel do ładowania nie wystarczy)

## 2. Okablowanie

### Dioda LED na GPIO 4

```
ESP32 GPIO 4 ──[ rezystor 220–330 Ω ]──►|── GND
                                   anoda  katoda
                         (dłuższa nóżka)  (krótsza nóżka, płaska strona obudowy)
```

1. Połącz GPIO 4 z rezystorem 220–330 Ω.
2. Drugi koniec rezystora połącz z **anodą** diody (dłuższa nóżka).
3. **Katodę** diody (krótsza nóżka, po spłaszczonej stronie obudowy) połącz z **GND** płytki.

Rezystor jest obowiązkowy. GPIO ESP32 daje 3,3 V i znosi najwyżej kilkanaście mA, a rezystor ogranicza prąd diody do około 5–10 mA.

Jeśli dioda jest wpięta odwrotnie, po prostu nie świeci i nic się nie psuje. Wystarczy ją obrócić.

### Serwo SG90 na GPIO 18

| Przewód SG90 | Kolor | Podłącz do |
|---|---|---|
| masa | **brązowy** | **GND** ESP32 |
| zasilanie | **czerwony** | **5V / VIN** ESP32 (5 V z USB) albo osobny zasilacz 5 V |
| sygnał | **pomarańczowy** | **GPIO 18** |

- **Nigdy nie zasilaj serwa z pinu 3V3.** Regulator 3,3 V na płytce nie da prądu, którego potrzebuje serwo. Płytka będzie się resetować, a serwo drgać.
- Przy osobnym zasilaczu 5 V masa musi być **wspólna**: połącz GND zasilacza z GND ESP32. Bez tego sygnał PWM nie ma punktu odniesienia.
- Opcjonalnie wepnij kondensator 470–1000 µF między 5V a GND, **blisko serwa**. Nóżka „+” idzie do 5V, a nóżka „−” (strona z paskiem na obudowie) do GND.
- Sygnał 3,3 V z GPIO 18 wystarcza do sterowania SG90.

**Brownout (spadek napięcia):** zablokowane albo gwałtownie ruszające serwo potrafi pobrać około 650 mA.
Objaw: w monitorze portu pojawia się `Brownout detector was triggered`, a płytka restartuje się w pętli. Co pomaga:
- kondensator przy serwie,
- krótsze i grubsze przewody zasilania,
- lepszy port USB albo zasilacz USB 2 A,
- osobne zasilanie 5 V dla serwa, ze wspólną masą.

Firmware wypisuje przy starcie `[boot] reset reason=...`; po resecie brownout dodaje głośne ostrzeżenie.
Po **3 resetach brownout z rzędu** firmware **nie podłącza serwa** (przerywa pętlę restartów, LED i łączność działają dalej;
polecenia serwa kończą się `FAILURE SERVO_NOT_ATTACHED`). Licznik zeruje się po 60 s stabilnej pracy — popraw zasilanie i zrestartuj płytkę.

### Inne płytki

- **ESP32-S3:** GPIO 4 i 18 są w porządku. Wybierz FQBN `esp32:esp32:esp32s3`. Jeśli korzystasz z natywnego portu USB, włącz opcję „USB CDC On Boot”.
- **ESP32-C3:** GPIO 18 i 19 to linie USB, więc **wybierz w panelu inny GPIO**, np. LED na 4, a serwo na 5. Firmware odrzuci niedozwolony pin z błędem `GPIO_NOT_ALLOWED:<n>`.
- **Klasyczny ESP32:** jako wyjścia dozwolone są `2, 4, 5, 12–19, 21–23, 25–27, 32, 33`. Piny 6–11 są podłączone do pamięci flash, a 34–39 są tylko wejściami (bez wyjścia i pull-upu) — oba zakresy odrzuca zarówno firmware, jak i backend (`GPIO_RESERVED` / `GPIO_INPUT_ONLY`).

## 3. Przygotowanie komputera (Arduino IDE 2.x lub arduino-cli)

1. W Arduino IDE otwórz *Boards Manager* i zainstaluj **esp32 by Espressif** w wersji **3.x** (sprawdzone na 3.3.12).
2. W *Library Manager* zainstaluj **ArduinoJson** (Benoit Blanchon) w wersji **7.x** (sprawdzone na 7.4.2).
   Z linii poleceń: `arduino-cli lib install "ArduinoJson@7.4.2"`.
   Biblioteka ESP32Servo **nie jest potrzebna**: serwo jest sterowane wbudowanym modułem LEDC.
3. Wybierz płytkę **ESP32 Dev Module** (`esp32:esp32:esp32`) albo **ESP32S3 Dev Module** (`esp32:esp32:esp32s3`).
4. Wybierz port COMx, który pojawi się po podłączeniu płytki (Menedżer urządzeń → Porty).
   Brak portu oznacza zwykle kabel bez linii danych albo brak sterownika CP210x / CH340.

Arduino IDE na Windows zawiera arduino-cli:

```bash
CLI="$LOCALAPPDATA/Programs/Arduino IDE/resources/app/lib/backend/resources/arduino-cli.exe"
"$CLI" board list                                   # port COMx po podłączeniu płytki
npm run esp32:compile                               # kompilacja kontrolna dla esp32 i esp32s3 (z tymczasowym config.h)
```

Samotest czystej logiki (dozwolone piny, PWM serwa, TTL, pierścień deduplikacji): wgraj `sportgrid_control/logic_test` i otwórz monitor 115200. Oczekiwany wynik: `ALL PASS`.

## 4. Rejestracja urządzenia (bez zmian w kodzie)

W panelu operatora:

1. Zaloguj się jako **Dyspozytor MOSiR** (rola OPERATOR), wejdź do **Dyspozytorni** (`/operator/devices`) i kliknij **„Zarejestruj ESP32”**.
2. Wybierz **obiekt** i **strefę**. Podaj nazwę (np. „ESP32 hala 01”) i, jeśli chcesz, identyfikator `dev-esp32-hall-01`.
3. Zostaw preset **LED (GPIO 4) + serwo (GPIO 18)** albo zmień w tabeli wyjść GPIO, kąty, czas impulsu lub moc nominalną.
4. Zapisz i **skopiuj token — wyświetla się tylko raz.** Strona pokazuje też gotowy fragment `config.h` do wklejenia.

Później, w szczegółach urządzenia:
- **„Wygeneruj nowy token”**, jeśli token zginął. Stary token przestaje działać od razu.
- **„Przenieś do obiektu”**, żeby przypisać płytkę do innego obiektu. Firmware i token zostają bez zmian.

Zamiast panelu możesz użyć curl. Działa to z sesją operatora demo, tylko przy `DEMO_MODE=true`:

```bash
API=http://localhost:3100/api/v1
TOKEN=$(curl -s -X POST $API/auth/demo-login -H 'content-type: application/json' -d '{"userId":"operator-01"}' \
  | node -pe "JSON.parse(require('fs').readFileSync(0)).token")
curl -s $API/facilities | node -pe "JSON.parse(require('fs').readFileSync(0)).items.filter(f=>f.id==='hall-01').map(f=>f.zones)"   # wybierz zoneId
curl -s -X POST $API/admin/facilities/hall-01/devices -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"id":"dev-esp32-hall-01","zoneId":"<zoneId>","name":"ESP32 hala 01","kind":"LIGHT","adapter":"HTTP_POLL","capabilities":["LIGHT"],"preset":"ESP32_LED_SERVO"}'
# odpowiedź: {"device":{...,"outputs":[led GPIO 4, servo GPIO 18]},"deviceToken":"..."}  <- token widoczny tylko teraz
```

## 5. Konfiguracja Wi-Fi i adresu backendu

```bash
cp edge/esp32/sportgrid_control/config.example.h edge/esp32/sportgrid_control/config.h   # config.h jest w .gitignore
```

Uzupełnij w `config.h`:

| Stała | Wartość |
|---|---|
| `WIFI_SSID`, `WIFI_PASS` | sieć **2,4 GHz** (ESP32 nie widzi sieci 5 GHz). Hotspot telefonu też działa, jeśli laptop jest w tej samej sieci. |
| `BACKEND_URL` | `http://<IP-laptopa-w-LAN>:3100`, **bez** ukośnika na końcu. **Nie** `localhost`: dla płytki to adres jej samej. |
| `DEVICE_ID` | identyfikator z rejestracji, np. `dev-esp32-hall-01` |
| `DEVICE_TOKEN` | token z rejestracji |
| `DEFAULT_LED_GPIO`, `DEFAULT_SERVO_GPIO` | piny używane przy pierwszym starcie. Potem obowiązuje konfiguracja z panelu, zapisana w pamięci NVS płytki. |

Żeby płytka dosięgła laptopa:

1. Uruchom `ipconfig` i odczytaj *Adres IPv4* karty **Wi-Fi** (np. `192.168.0.233`). Płytka i laptop muszą być w **tej samej sieci**.
2. Serwer Next musi słuchać na wszystkich interfejsach: `npx next dev -p 3100 -H 0.0.0.0`.
   Sprawdź to z telefonu w tej samej sieci, otwierając `http://<IP>:3100`.
3. Odblokuj port w Zaporze Windows. Jednorazowo, w PowerShell uruchomionym jako administrator:
   `netsh advfirewall firewall add rule name="SPORTGRID 3100" dir=in action=allow protocol=TCP localport=3100`
   Możesz też zezwolić `node.exe` na dostęp w sieciach prywatnych, gdy Windows o to zapyta. Sieć Wi-Fi ustaw jako **prywatną**.
4. **HTTP czy HTTPS:**
   - Demo w LAN używa `http://`. Token jest wtedy przesyłany jawnie, więc rób to tylko w zaufanej sieci demo.
   - Dla `https://` dodaj `#define ROOT_CA_PEM "..."`. Bez tego firmware połączy się bez weryfikacji certyfikatu i wypisze w logu wyraźne ostrzeżenie.

## 6. Wgranie i monitor portu szeregowego

W Arduino IDE:
1. Otwórz `edge/esp32/sportgrid_control/sportgrid_control.ino`.
2. Wybierz płytkę i port.
3. Kliknij **Upload**.
4. Otwórz *Serial Monitor* z prędkością **115200**.

Z arduino-cli:

```bash
cd edge/esp32
"$CLI" compile --fqbn esp32:esp32:esp32 sportgrid_control
"$CLI" upload  --fqbn esp32:esp32:esp32 -p COM5 sportgrid_control
"$CLI" monitor -p COM5 -c baudrate=115200
```

Oczekiwany log wygląda mniej więcej tak (token i hasło Wi-Fi nigdy nie są wypisywane):

```
==================================================
 SPORTGRID CONTROL sgc-1.0.0
 chip=ESP32-D0WD-V3 rev=3 mac=24:6F:28:AA:BB:CC
 device=dev-esp32-hall-01 backend=http://192.168.0.233:3100
 serial: s=status l=LED toggle v=servo test r=reboot
==================================================
[cfg] applied (defaults) led=4 servo=18
[wifi] connecting to "moja-siec-2.4"...
[wifi] connected ip=192.168.0.50 rssi=-58
[cfg] applied c-5f2a91 led=4 servo=18
[hb] 200 led=OFF servo=LOCKED
[cmd] id=cmabc123 SET_OUTPUT led->ON gpio=4
[ack] id=cmabc123 SUCCESS 200 status=ACKED
[hb] 200 led=ON servo=LOCKED
[cmd] id=cmdef456 PULSE_SERVO servo gpio=18 3000ms
[servo] open 90 deg, return in 3000 ms
[ack] id=cmdef456 SUCCESS 200 status=ACKED
[servo] returned closed (servo, 0 deg)
[hb] 200 led=ON servo=LOCKED
```

W monitorze możesz wpisywać jednoliterowe komendy, przydatne przy debugowaniu bez backendu:

| Klawisz | Działanie |
|---|---|
| `s` | status: Wi-Fi, konfiguracja, stany pinów, zaległy ACK |
| `l` | lokalne przełączenie LED; najbliższy heartbeat zgłosi zmianę stanu |
| `v` | samotest serwa |
| `r` | restart płytki |

## 7. Jak to działa (gwarancje)

**Brak udawanego sukcesu.** Panel pokazuje „Potwierdzone przez ESP32” dopiero wtedy, gdy płytka wyśle ACK.
Dla LED płytka najpierw wykonuje `digitalWrite`, potem odczytuje pin (`digitalRead`) i dopiero wtedy wysyła ACK.
Jeśli odczyt nie zgadza się z poleceniem, ACK ma wynik `FAILURE READBACK_MISMATCH`.

**Stan zgłoszony to nie stan zweryfikowany.**
- Heartbeat niesie **stan wyjścia GPIO (zgłoszony przez ESP32)**, czyli poziom pinu. To nie dowód, że lampa świeci albo że drzwi się otworzyły.
- **Stan zweryfikowany czujnikiem** pojawia się tylko wtedy, gdy w panelu ustawisz `sensorGpio`, np. kontaktron zwierający do GND. Pin pracuje jako `INPUT_PULLUP`, a stan LOW oznacza ACTIVE.
- Bez czujnika panel pokazuje „niezweryfikowany (brak czujnika)”.

**Idempotencja.**
- Płytka zapisuje ID polecenia w pamięci NVS (pierścień 16 ostatnich ID) **zanim** je wykona.
- Jeśli to samo polecenie przyjdzie ponownie (bo zginął ACK albo płytka się zrestartowała), płytka tylko powtarza ACK z zapisanym wynikiem. Serwo nie otworzy się drugi raz.
- Niewysłany ACK też leży w NVS i jest ponawiany, również po restarcie. Ponawianie kończy odpowiedź 2xx albo ostateczny błąd 4xx (np. 410 po przekroczeniu TTL).

**TTL (czas ważności polecenia).**
- Płytka liczy go z odpowiedzi serwera (`expiresAt − serverNow`), więc jej własny zegar nie ma znaczenia.
- Jeśli zostało mniej niż 0,5 s albo TTL przekracza 60 s, płytka nie wykonuje polecenia i odpowiada `FAILURE TTL_EXPIRED_ON_DEVICE`.
- Polecenie niepotwierdzone w czasie TTL (LED: 30 s, serwo: 15 s) serwer oznacza jako **EXPIRED**. Panel pokazuje wtedy „Wygasło — brak potwierdzenia”.

**Utrata Wi-Fi.**
- Wyjścia **zachowują ostatni stan**, co przy niskim napięciu jest bezpieczne.
- Płytka nie wykonuje wtedy żadnych poleceń i co 10 s próbuje połączyć się ponownie.
- Po 30 s bez kontaktu panel pokazuje „Offline” i „rzeczywisty stan wyjść nieznany”.

**Zmiana konfiguracji.**
- Zmiana GPIO w panelu zmienia `configVersion`. Płytka pobiera nową konfigurację w ciągu kilku sekund i zapisuje ją w NVS.
- Niedozwolony pin: płytka odrzuca całą nową konfigurację i dalej działa na starych pinach, a panel pokazuje `configError`.
- Polecenie z innym GPIO niż ten skonfigurowany na płytce kończy się `FAILURE CONFIG_MISMATCH`. Płytka nie steruje pinem, którego nie zna.

**Watchdog i restart.** Watchdog restartuje płytkę po 30 s zawieszenia. Po każdym restarcie LED jest wyłączony, a serwo w pozycji zamkniętej.

Kody błędów, które płytka może wysłać w ACK:

| Kod | Znaczenie |
|---|---|
| `UNSUPPORTED_COMMAND` | nieobsługiwany typ polecenia albo akcja niepasująca do rodzaju wyjścia |
| `UNKNOWN_OUTPUT` | płytka nie ma wyjścia o tym kluczu |
| `GPIO_NOT_ALLOWED` | pin niedozwolony na tym układzie |
| `TTL_EXPIRED_ON_DEVICE` | za mało czasu na wykonanie albo nieprawidłowy TTL |
| `READBACK_MISMATCH` | odczyt pinu po zapisie nie zgadza się z poleceniem |
| `SERVO_NOT_ATTACHED` | nie udało się uruchomić PWM dla serwa |
| `CONFIG_MISMATCH` | serwer i płytka mają różne przypisanie GPIO |
| `DUPLICATE_UNKNOWN_RESULT` | restart dokładnie w trakcie wykonania; wynik nieznany, więc akcja nie jest powtarzana |

## 8. Procedura demonstracji

1. Podłącz LED i SG90 jak w §2 i włóż płytkę do USB.
2. W panelu: `/operator/devices` → **„Zarejestruj ESP32”**. Wybierz obiekt `hall-01`, strefę i preset LED (GPIO 4) + serwo (GPIO 18). Skopiuj token.
3. Uzupełnij `config.h` (§5) i wgraj firmware. W monitorze (115200) powinny pojawić się `[wifi] connected`, `[cfg] applied c-xxxx led=4 servo=18` i `[hb] 200`.
4. Otwórz szczegóły urządzenia. Powinno być **Online**, ostatni heartbeat sprzed kilku sekund, a przy LED „OFF — stan wyjścia GPIO (zgłoszony przez ESP32)” obok „niezweryfikowany (brak czujnika)”.
5. Kliknij **„Włącz”**. Przebieg polecenia przechodzi Oczekuje → Dostarczono → **Potwierdzone przez ESP32**, a dioda fizycznie się zapala. Kliknij **„Wyłącz”**: dioda gaśnie.
6. Kliknij **„Aktywuj serwo (zamek)”**. Serwo obraca się o 90° i po 3 s wraca. Polecenie ma status ACKED, a w dzienniku zdarzeń jest wpis z nazwiskiem operatora.
7. Automatyzacja: dodaj „Wyłącz światło” codziennie o *<czas serwera + 2 min>* albo regułę „Gdy włączone > 1 min”. Włącz LED i poczekaj (albo kliknij „Uruchom teraz (test)”). Dioda fizycznie gaśnie, a wykonanie widać w „Historia wykonań”.
8. Karta energii pokazuje **„Szacowany unikniony koszt — Szacunek, nie pomiar”**: moc nominalna × czas × cena, wszystko z konfiguracji.
9. Odłącz zasilanie płytki. W ciągu 30 s panel pokazuje **Offline** i „stan nieznany”, przycisk serwa jest nieaktywny, a polecenie LED po 30 s ma status „Wygasło”.

### Emulator testowy (bez płytki)

Do testów backendu i panelu bez płytki służy **emulator testowy**. To **nie** jest fizyczny ESP32: przedstawia się jako `emu-1.0.0`, a panel oznacza go odznaką „EMULATOR”.

```bash
EMU_DEVICE_ID=dev-esp32-hall-01 EMU_DEVICE_TOKEN=<token> npm run esp32:emu
```

Zmienne opcjonalne:
- `EMU_BASE_URL` (domyślnie `http://localhost:3100`)
- `EMU_POLL_MS`, `EMU_HB_MS`
- `EMU_FAIL_NEXT=READBACK_MISMATCH`: następne polecenie skończy się wynikiem FAILURE

## 9. Rozwiązywanie problemów

| Objaw | Przyczyna i naprawa |
|---|---|
| `[http] 401` | Zły `DEVICE_TOKEN`. Wygeneruj nowy w panelu i wgraj firmware ponownie. |
| `[http] 403` | `DEVICE_ID` nie pasuje do tokenu (token należy do innego urządzenia). |
| `[poll] http=-1`, connection refused, timeout | Zły IP w `BACKEND_URL` albo `localhost` zamiast IP; zapora Windows; serwer nie słucha na 0.0.0.0; płytka jest w innej sieci. |
| `[wifi] connecting...` bez końca | Sieć 5 GHz (ESP32 obsługuje tylko 2,4 GHz), złe hasło albo za słaby sygnał. |
| Restart w pętli, `Brownout detector was triggered` | Zasilanie serwa: dodaj kondensator, użyj lepszego USB albo osobnego 5 V ze wspólną masą. Nigdy nie zasilaj serwa z 3V3. |
| LED nie świeci, choć ACK to SUCCESS i `level=1` | Dioda jest odwrotnie (dłuższa nóżka ma iść do rezystora) albo brakuje połączenia z GND. |
| Serwo drga albo nie wraca | Brak wspólnej masy, zasilanie z 3V3 zamiast 5V albo słaby port USB. |
| `configError GPIO_NOT_ALLOWED:<n>` | Ten pin jest niedozwolony na tym układzie. Wybierz w panelu inny GPIO. |
| `FAILURE CONFIG_MISMATCH` | Płytka nie pobrała jeszcze nowej konfiguracji. Ponów polecenie za kilka sekund. |
| Polecenia mają status `EXPIRED` | Płytka jest offline albo nie odpytuje serwera. TTL liczy zegar serwera, nie płytki. |
| `https` nie działa | Brak `ROOT_CA_PEM` albo zły certyfikat. Do demo w LAN użyj `http://`. |
