# SPORTGRID — sport po dzwonku

**Platforma, która zamienia puste po lekcjach szkolne baseny, sale i Orliki w obiekty dostępne z telefonu — a MOSiR-owi daje jeden panel do sprzedaży, dostępu i kontroli urządzeń.**

Hackathon „Sport po dzwonku” · MOSiR Lublin × Techni Schools · 10–11.12.2026

![Next.js 15](https://img.shields.io/badge/Next.js-15-000?logo=nextdotjs) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white) ![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white) ![Prisma 6](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma) ![ESP32](https://img.shields.io/badge/ESP32--S3-prawdziwy%20sprz%C4%99t-E7352C?logo=espressif&logoColor=white) ![Testy](https://img.shields.io/badge/testy-193%20backend%20%C2%B7%2078%20pakiety%20%C2%B7%2064%20E2E-2EA44F)

> **W 30 sekund:** mieszkaniec znajduje wolny obiekt przy szkole (ranking kieruje go tam, gdzie jest luźno), płaci w telefonie, otwiera furtkę biletem — a światło na obiekcie zapala się przy wejściu i gaśnie samo 5 minut po rezerwacji, gdy obiekt jest wolny. Szkoła ma twarde pierwszeństwo w kalendarzu, MOSiR — jeden panel do wszystkich obiektów, gmina — raport pilotażu. Działa end-to-end na prawdziwej bazie i prawdziwym ESP32.

| Dla kogo | Co dostaje |
|---|---|
| **Mieszkaniec** | Mapa obiektów przy szkołach, wolne terminy, płatność w telefonie, bilet z kodem/QR, otwarcie furtki z telefonu. Bez dzwonienia i woźnego. |
| **Szkoła (dyrekcja)** | Własny harmonogram z pierwszeństwem: blokady (lekcje, remont, dzień otwarty) natychmiast zdejmują sloty z puli; system nie pozwoli zarezerwować czasu szkolnego ani wejść do innej strefy budynku. |
| **MOSiR (dyspozytor)** | Jeden panel dla wielu obiektów: rezerwacje, harmonogramy, urządzenia (zamki, światło), zdarzenia i alerty, automatyzacje, dopasowanie terminów, konfiguracja nowego obiektu bez programisty. |
| **Gmina** | Raport pilotażu (wykorzystanie okien, rezerwacje, uczestnicy, niezaspokojony popyt) i benchmark algorytmu — tylko do odczytu. Na demo raport pokazujemy w panelu MOSiR (Finanse → Raport pilotażu); osobny panel `/municipal` działa, ale konto gminy jest ukryte na ekranie logowania. |

### Jak projekt odpowiada na kryteria oceny

| Kryterium (pkt) | Co pokazujemy | Gdzie sprawdzić |
|---|---|---|
| **Jakość kodu i architektury (25)** | Modularny monolit z czystą domeną (`server/services`, `server/domain/slots.ts`), jeden kontrakt typów + Zod dla frontu, backendu i algorytmu, model danych 1:1 z modelem z wyzwania, migracje tylko addytywne, jednolite błędy API, deterministyczny seed | [§9 Architektura](#9-architektura-i-model-danych), `lib/contracts/`, `prisma/schema.prisma` |
| **Działające demo (20)** | **S1 i S2 end-to-end**, do tego S3, S7, S8 (światło), S9; jedna komenda `npm run demo`; prawdziwe ESP32 | [§1 Scenariusze](#scenariusze-s1s9), [§3 Demo](#3-demo-scenariusze-i-konta) |
| **Trafność (20)** | Cztery role z osobnymi panelami i uprawnieniami: mieszkaniec, szkoła (pierwszeństwo), MOSiR (operator), gmina (raport); 29 prawdziwych obiektów Lublina | [§4 Decyzje](#4-decyzje-projektowe) |
| **Użyteczność i UX (15)** | Rezerwacja bez instrukcji: mapa → „Polecany” → slot → płatność → bilet → furtka; PWA na telefon; spójny panel MOSiR i szkoły (jasny/ciemny motyw), prawdziwa mapa z podglądem obiektu; obsługa klawiaturą i czytnikiem ekranu (fokus, Escape, role ARIA); E2E na telefonie, tablecie i komputerze | `/app`, `/operator` |
| **Prezentacja (10)** | Gotowe odpowiedzi na pytania o AI i wąskie gardła | [§5 Wąskie gardła](#5-wąskie-gardła-i-skalowanie), [§12 Praca z AI](#12-praca-z-ai) |
| **Bezpieczeństwo i potencjał (10)** | Kody z CSPRNG szyfrowane AES-256-GCM, tokeny tylko jako hash, RBAC z testem macierzy, brak danych kart, brak fałszywego sukcesu przy awarii, konfiguracja nowego obiektu bez kodu | [§8 Bezpieczeństwo](#8-bezpieczeństwo-i-rodo), [§7 Urządzenia](#7-sterowanie-urządzeniami-sportgrid-control-esp32) |

---

## Spis treści

1. [Co działa — mapa wymagań wyzwania](#1-co-działa--mapa-wymagań-wyzwania)
2. [Szybki start](#2-szybki-start)
3. [Demo: scenariusze i konta](#3-demo-scenariusze-i-konta)
4. [Decyzje projektowe](#4-decyzje-projektowe)
5. [Wąskie gardła i skalowanie](#5-wąskie-gardła-i-skalowanie)
6. [Algorytmy: ranking „Polecany” i dopasowanie terminów](#6-algorytmy)
7. [Sterowanie urządzeniami (SPORTGRID CONTROL, ESP32)](#7-sterowanie-urządzeniami-sportgrid-control-esp32)
8. [Bezpieczeństwo i RODO](#8-bezpieczeństwo-i-rodo)
9. [Architektura i model danych](#9-architektura-i-model-danych)
10. [Dane testowe](#10-dane-testowe)
11. [Testy](#11-testy)
12. [Praca z AI — co wygenerował model i jak to sprawdzaliśmy](#12-praca-z-ai)
13. [Ograniczenia (uczciwie)](#13-ograniczenia-uczciwie)
14. [API v1 — referencja](#14-api-v1--referencja)

---

## 1. Co działa — mapa wymagań wyzwania

### Obszary

| Obszar | Status | Gdzie |
|---|---|---|
| **01 Czas szkoły, czas operatora** (rdzeń) | ✅ działa | Okna MOSiR + blokady `SCHOOL`/`MAINTENANCE` z pierwszeństwem, kolizje → 409. `server/domain/slots.ts`, `server/services/schedule.ts`, panel `/school` |
| **02 Zarezerwuj i zapłać** (rdzeń) | ✅ działa | Slot → HOLD 15 min (licznik z serwera) → płatność mock (sukces/porażka) → bilet z kodem i QR. `/app`, `server/services/bookings.ts` |
| **03 Wejdź bez kluczy** | ✅ rdzeń / ◐ rozszerzenia | Kod ważny tylko w oknie rezerwacji i tylko dla stref zasobu; otwarcie z telefonu → polecenie z TTL → sukces dopiero po potwierdzeniu urządzenia; pierwsze otwarcie = check-in, który zapala światło. Brak: kod cykliczny, passage mode |
| **04 Check-in i odpowiedzialność** | ◐ częściowo | Pełny log zdarzeń (kto, kiedy, które urządzenie, wynik). Brak: check-in ze zdjęciem usterki, licznik błędnych kodów |
| **05 Dyspozytor i dashboard** | ✅ działa (część ekranów na danych demo) | `/operator`: sieć obiektów pilotażu, urządzenia (bateria < 20% → alert), zdarzenia, alerty, **oświetlenie tylko na czas rezerwacji**, automatyzacje, harmonogram, dopasowanie terminów, konfiguracja obiektów |
| **06 Plan B i raport dla gminy** | ✅ działa | Awaria urządzenia → brak fałszywego sukcesu, ekran planu B, zdarzenie CRITICAL. Raport pilotażu `/municipal` |

**Ponad wymagania:** algorytm dopasowania terminów z benchmarkiem vs FIFO, ranking „Polecany” kierujący ruch do luźniejszych obiektów, **prawdziwe ESP32** (oświetlenie boiska; obsługa serwa-zamka w kodzie) sterowane z panelu, prawdziwa mapa sieci obiektów z KPI na żywo, jasny i ciemny motyw panelu, 29 prawdziwych szkolnych obiektów Lublina z OpenStreetMap, PWA instalowana na iOS, konfiguracja nowego obiektu bez zmian w kodzie.

<a id="scenariusze-s1s9"></a>

### Scenariusze S1–S9

| Scen. | Status | Jak to pokazać |
|---|---|---|
| **S1** Godzina na Orliku | ✅ end-to-end | `/app` → Orlik → slot → płatność → bilet → „Otwórz” → furtka potwierdza (E2E: `e2e/tests/resident.spec.ts`) |
| **S2** Porzucona płatność | ✅ | HOLD wygasa po 15 min (leniwie, bez crona) → status `EXPIRED`, slot wraca do puli, kod nie powstaje (kod jest wydawany dopiero po płatności). Test: `tests/bookings.test.ts` |
| **S3** Szkoła zmienia plan | ◐ | `/school`: blokada w wolnym terminie → slot znika u mieszkańca; blokada na opłaconą rezerwację → **409 z listą kolidujących rezerwacji** (szkoła widzi, kogo dotyczy). Seed zawiera anulowaną rezerwację ze zwrotem po zmianie planu. Brak: automatyczne powiadomienie i propozycja przeniesienia |
| **S4** Klub na semestr | ✗ | Są grupy i zasoby „tylko dla grup” (`GROUPS_ONLY`); kod cykliczny — w planach |
| **S5** Check-in ze zdjęciem | ✗ | Są zdjęcia obiektów (z usuwaniem EXIF); check-in — w planach |
| **S6** Ktoś zgaduje kod | ◐ | Limit prób otwarcia (429) i log każdej odmowy; alert po 5 błędnych kodach z klawiatury — w planach (otwieranie idzie z telefonu, nie z klawiatury) |
| **S7** Bateria i zdalne otwarcie | ◐ | Alert poniżej 20% (zdarzenie `DEVICE_BATTERY_LOW` + plakietka w panelu, ten sam próg); w danych zamek sali SP 104 ma 14%. Operator zdalnie uruchamia zamek (serwo) z audytem. Brak: kod serwisowy |
| **S8** Domofon i światło | ✅ światło / ✗ domofon | Automatyzacja **„Światło pod rezerwację”** na prawdziwym ESP32: **check-in** (pierwsze potwierdzone otwarcie wejścia biletem) zapala światło, **5 min po końcu rezerwacji** gaśnie — tylko gdy obiekt jest wolny (brak trwającej rezerwacji i żadnej zaczynającej się w ciągu 15 min). No-show nie pali prądu. Test: `tests/control.test.ts` §14. Brak: domofon |
| **S9** Raport pilotażu | ✅ | `/municipal`: wykorzystanie okien, rezerwacje, uczestnicy, anulowane/wygasłe, niezaspokojony popyt, 30/90 dni |

---

## 2. Szybki start

Wymagania: **Node ≥ 22.18**, **Docker** (PostgreSQL 17). Bez kluczy API i zewnętrznych usług.

```bash
cp .env.example .env
npm ci
npm run setup          # Postgres :5433 + migracje + seed
npm run db:import-real # 29 prawdziwych obiektów Lublina (OSM) — po każdym seedzie
npm run dev            # http://localhost:3000   (API: /api/v1)
```

**Jedna komenda do prezentacji** (build produkcyjny, reset danych, zegar scenariusza):

```bash
npm run demo           # scenariusz A: rezerwacja, płatność, bilet, szkoła, dopasowanie, konfiguracja
npm run demo -- B      # otwarcie wejścia z telefonu → potwierdzenie urządzenia
npm run demo -- D      # awaria kołowrotu basenu → plan B
npm run demo -- B --sim  # jw., zamek obsługuje osobny proces symulatora
```

| Komenda | Co robi |
|---|---|
| `npm run check` | typecheck + lint + wszystkie testy (backend na prawdziwym PostgreSQL, pakiety) |
| `npm run test:e2e` | Playwright na osobnej bazie, buildzie i porcie (nie rusza bazy dev) |
| `npm run demo:reset` / `demo:info` | deterministyczny reset danych / ściągawka: konta, zegary scenariuszy, urządzenia |
| `npm run sim [-- <deviceId>]` | symulator zamka SmartGate przeciw lokalnemu API |
| `npm run esp32:emu` / `esp32:compile` | emulator ESP32 / kompilacja firmware |
| `npm run db:seed` / `db:reset` / `db:export` | seed / reset schematu / eksport JSON fixtures |

Windows: przy działającym `next dev` `prisma generate` może zgłosić `EPERM` — zatrzymaj serwer i powtórz `npm install`.

---

## 3. Demo: scenariusze i konta

Logowanie demo jednym kliknięciem (`DEMO_MODE=true`). Rola zawsze z bazy, nigdy z żądania.

| Konto | Rola | Do czego |
|---|---|---|
| `res-001` | Mieszkaniec | Anna K. — rezerwacje, bilet, otwarcie furtki |
| `res-002` | Mieszkaniec | lider grupy futsalowej — może rezerwować salę „tylko dla grup” |
| `school-04-admin` | Szkoła | dyrekcja SP 104 — harmonogram, blokady, konflikt 409 |
| `operator-01` | Operator MOSiR | wszystko: panel, urządzenia, zdarzenia, dopasowanie, konfiguracja |
| `municipal-01` | Gmina | raport pilotażu i benchmark (odczyt) |

| Scen. | Konto | Przebieg | Zegar |
|---|---|---|---|
| A | `res-001` | obiekt → slot → HOLD 15 min → płatność (najpierw porażka, potem sukces) → bilet; operator widzi zdarzenia | realny |
| B | `res-001` | sala SP 104 (15.12, 18:30) → „Otwórz wejście” → urządzenie potwierdza → „czujnik potwierdza otwarcie”; inna strefa → odmowa `WRONG_ZONE` | `2026-12-15T17:25Z` |
| C | `operator-01` | dopasowanie terminów: otwarte żądania → rekomendacja → zwykły HOLD; benchmark vs FIFO | realny |
| D | `res-001` | basen 16.12, 17:00 — kołowrót w awarii → 503, plan B, zdarzenie CRITICAL; **brak fałszywego sukcesu** | `2026-12-16T15:55Z` |
| Szkoła | `school-04-admin` | blokada w wolnym terminie (slot znika) → blokada na opłaconą rezerwację → 409 z listą ID | realny |
| Konfiguracja | `operator-01` | `/operator/facilities/pilot`: szkoła → obiekt → strefy → zasób → godziny → urządzenia → aktywacja | realny |
| ESP32 | `operator-01` | `/operator/devices`: rejestracja płytki (token jednorazowy) → światło WŁ/WYŁ i serwo z ACK → automatyzacja **„Pod rezerwację”** (Dodaj → Wyzwalacz) → mieszkaniec otwiera wejście biletem = check-in → LED się zapala → 5 min po końcu rezerwacji, gdy obiekt wolny, LED gaśnie | realny |

**Tryb prezentacji** (panel MOSiR → Ustawienia → „Tryb prezentacji”, API `POST /api/v1/admin/demo-stage`, tylko przy `DEMO_MODE`): do pokazu na żywo. Czyści bilety konta demo (lista „Moje bilety” jest pusta do pierwszego zakupu), wyłącza ograniczenia, które na scenie przeszkadzają (limit blokad, minimalne wyprzedzenie, „tylko dla grup”, czekanie na godzinę ważności biletu), zamek bez łączności obsługuje adapter wirtualny, a każde potwierdzone otwarcie furtki zapala oświetlenie na podłączonym ESP32. Stan jest zapisany w `.demo-stage.json`, więc restart serwera go nie gubi. Po wyłączeniu obowiązują zwykłe zasady. W testach tryb jest zawsze wyłączony.

**Zegar demo** (`DEMO_CLOCK_START`, tylko w trybie demo): serwer startuje od podanej chwili i płynie normalnie — w południe można pokazać wieczorny slot bez łamania reguł. `/api/v1/meta` zwraca `clockMode: "DEMO_OFFSET"`.

---

## 4. Decyzje projektowe

### Jak rozdzieliliśmy czas szkoły i czas operatora

- **Dwie warstwy w jednym kalendarzu zasobu.** Okna `OPERATOR` (MOSiR) definiują, *kiedy* w ogóle można sprzedawać. Blokady `SCHOOL` i `MAINTENANCE` są **odejmowane** od okien (z buforem) i **zawsze wygrywają**.
- **Sloty liczymy, nie przechowujemy.** Siatka slotów powstaje z okien (`duration + bufor`), minus blokady, minus zajętość z bazy. Jedna czysta funkcja (`server/domain/slots.ts`) liczy dostępność dla mieszkańca, HOLD i algorytm — nie ma trzech wersji prawdy.
- **Szkoła nie może „przypadkiem” skasować klienta.** Blokada nachodząca na opłaconą rezerwację → `409 SCHEDULE_CONFLICT` z listą kolidujących rezerwacji. Decyzja (przeniesienie, anulowanie ze zwrotem) jest świadoma, nie cicha.
- **Kontrola także przy wejściu.** `POST /access/unlock` sprawdza aktualne blokady szkoły — nawet ważny bilet nie otworzy drzwi, jeśli szkoła zablokowała ten czas po zakupie.
- Przedziały `[start, end)`, UTC w bazie, Europe/Warsaw w regułach (zmiana czasu obsłużona).

### Jak generujemy i unieważniamy kody

- **Generowanie:** kod biletu powstaje dopiero po udanej płatności — 10 znaków z CSPRNG (~50 bitów). W bazie: HMAC-SHA256 (weryfikacja) + AES-256-GCM z losowym IV (żeby właściciel mógł go ponownie wyświetlić). **Nigdy** w logach ani zdarzeniach.
- **Ważność:** od 15 min przed do 15 min po rezerwacji, tylko strefy przypisane do zasobu (wejście → szatnia → obiekt, a nie reszta szkoły).
- **Unieważnianie:** anulowanie ustawia `revokedAt` i zamienia oczekujące polecenia dla urządzeń w `FAILED`. Grant jest sprawdzany **ponownie** w chwili wydania polecenia urządzeniu i przy ACK.
- **Otwarcie = jednorazowe polecenie z TTL 15 s**, idempotentne po `requestId`. Sukces pokazujemy dopiero po potwierdzeniu urządzenia (ACK), a „otwarte” — dopiero gdy czujnik drzwi to zgłosi.

### Co się dzieje, gdy technologia zawodzi

| Awaria | Zachowanie |
|---|---|
| Urządzenie offline | Polecenie nie zostanie odebrane, TTL wygasa → `EXPIRED`. UI pokazuje plan B (kontakt z dyspozytorem), operator dostaje zdarzenie. **Nigdy fałszywy sukces.** |
| Awaria kołowrotu basenu | `503`, ekran planu B, zdarzenie `CRITICAL` (scenariusz D) |
| Spóźnione ACK | `410` — impuls po czasie nie jest liczony jako sukces |
| Niska bateria zamka | poniżej 20%: zdarzenie `DEVICE_BATTERY_LOW`, alert w panelu (ten sam próg w backendzie i UI) |
| Brak płatności | HOLD wygasa po 15 min, slot wraca do puli — poprawność nie zależy od crona (wygasanie leniwe przy odczycie/zapisie) |
| Restart serwera w trakcie automatyzacji | okno nadrabiania 15 min; każde wykonanie zapisane z unikalnym kluczem → brak podwójnego wykonania |
| Ewakuacja | zawsze niezależna od aplikacji — system steruje impulsem otwarcia, nie blokuje wyjścia |

### Z czego świadomie zrezygnowaliśmy

- **Prawdziwa bramka płatności i ESOK** — mock z idempotencją i statusami (`SUCCEEDED`/`FAILED`/`REFUNDED`); podłączenie PayU/P24 to wymiana adaptera, nie przebudowa.
- **OAuth Google/Apple** — logowanie demo; model sesji (token hash w bazie, cookie httpOnly) jest gotowy pod dostawcę tożsamości.
- **Fizyczny zamek na serwie SG90** — był w planach i jest obsłużony w kodzie (wyjście `SERVO_ACCESS` na GPIO 18, polecenia z ACK, impuls przy otwarciu furtki), ale w trakcie hackathonu spaliliśmy serwo 🙃. Na demo furtka jest więc symulowana w aplikacji (wirtualny zamek z potwierdzeniem), a na prawdziwym ESP32 pokazujemy oświetlenie boiska (LED na GPIO 4), które zapala się przy otwarciu furtki biletem. Podłączenie nowego serwa nie wymaga zmian w kodzie.
- **Kody cykliczne, check-in ze zdjęciem, domofon, kod serwisowy** — wybraliśmy dokończenie przepływu S1/S2 + prawdziwego sprzętu zamiast wielu niedokończonych ekranów.
- **Szyfrowanie AES-128 do zamków z PRD** — nasze urządzenia uwierzytelniają się tokenem per urządzenie (w bazie tylko SHA-256, token ważny tylko dla swojego `deviceId`); firmware obsługuje HTTPS z przypiętym certyfikatem CA (w sieci demo działa po HTTP). Protokół TTLock to kwestia adaptera.
- **Ceny dynamiczne** — ranking obłożenia jest gotowy; cennik zależny od pory/obłożenia to następny krok (nigdy od tożsamości klienta).

---

## 5. Wąskie gardła i skalowanie

| Pytanie | Odpowiedź w kodzie |
|---|---|
| **Dwie osoby klikają ten sam slot** | Każdy zapis zmieniający zajętość idzie przez `withResourceLock`: transakcja + `SELECT … FOR UPDATE` na wierszu zasobu. Jeden wygrywa, drugi dostaje `409 SLOT_TAKEN`. Test: równoczesne HOLD na zasób na wyłączność → dokładnie jeden zwycięzca. |
| **Basen z limitem miejsc** | Zasób `CAPACITY`: 12 równoczesnych HOLD → limit nie zostaje przekroczony (test). |
| **Podwójna płatność** | Klucz `Idempotency-Key` + częściowy unikalny indeks: najwyżej jedna udana płatność na rezerwację (test równoczesnych płatności). |
| **Blokada 15 min** | Zajętość liczona z bazy (`CONFIRMED` + `HOLD` przed `holdExpiresAt`), nie z cache; wygasanie leniwe pod tą samą blokadą zasobu. Limit 3 aktywnych HOLD na użytkownika. |
| **Zamek bez połączenia** | TTL polecenia + plan B, patrz wyżej. Urządzenie odpytuje serwer (HTTP polling) — nie potrzebuje publicznego IP ani otwartych portów w szkole. |
| **5 obiektów kontra 40** | Obiekty są konfiguracją, nie kodem: kreator `/operator/facilities/pilot` (API `/admin/*`) tworzy szkołę, obiekt, strefy, zasoby, godziny i urządzenia; od aktywacji obiekt działa tą samą ścieżką co seed. Blokady są per zasób — rezerwacje różnych obiektów nie czekają na siebie. Algorytm dzieli problem na dni i obiekty. |
| **Gdzie się zatka naprawdę** | Limiter prób jest w pamięci procesu (jeden węzeł) — przy wielu instancjach trzeba go przenieść do Redis/Postgres. Polling 1 s × N urządzeń — przy setkach urządzeń przejście na długie odpytywanie lub MQTT. |

---

## 6. Algorytmy

### Ranking „Polecany” (aplikacja mieszkańca)

Cel: **wykorzystać infrastrukturę, która stoi pusta**, zamiast odsyłać ludzi z kwitkiem z obiektu, który wszyscy znają.

```
wynik = 70 · (średnie obłożenie − obłożenie obiektu) + 30 · bliskość
```

Obiekt luźniejszy od średniej dostaje plus, bliskość dokłada mniejszą wagę; obiekty bez wolnego terminu lądują na końcu, najlepszy dostępny dostaje etykietę „Polecany”. Obłożenie liczone z `/availability` (basen: zajęte miejsca w sesji; sale/boiska: udział zajętych slotów w dniu). Kod: `lib/demo/ranking.ts`, `components/resident-app/state/selectors.ts`. Obecnie liczony po stronie klienta; docelowo endpoint rekomendacji na serwerze.

### Dopasowanie terminów (panel operatora) — `packages/optimizer`

Gdy wiele grup chce podobnych godzin, „kto pierwszy, ten lepszy” (FIFO) marnuje sloty. Optymalizator rozkłada zgłoszony popyt na wolne sloty tak, by **obsłużyć jak najwięcej osób** przy twardych ograniczeniach.

- **Ograniczenia twarde:** dozwolone zasoby, sport, liczba osób ≤ pojemność, długość, budżet, okno czasowe ± elastyczność, bufor, pojemność `CAPACITY`, dyżur ratownika.
- **Cel:** leksykograficznie — liczba obsłużonych żądań (lub osobominuty), potem suma miękkich preferencji (preferowany obiekt, przesunięcie czasu, cena, dystans, fragmentacja).
- **Metoda:** zachłanny start + naprawa, potem **branch-and-bound** z ograniczeniami górnymi; dowód optimum względem zbioru kandydatów (limit węzłów deterministyczny, żeby wynik nie zależał od maszyny). Poprawność sprawdzana wyczerpującą wyrocznią na losowych instancjach (100 ziaren).
- **Wyjaśnialność:** każdy przydział ma uzasadnienie po polsku, każde nieprzydzielone żądanie — kod przyczyny i ID żądań, które je zablokowały.
- **Bezpiecznik:** rekomendacje są tylko do odczytu; zatwierdzenie idzie zwykłym `POST /bookings/hold` (ta sama kontrola i blokada). Niezależny walidator `alignToSlots` odrzuca każdy nierezerwowalny przydział — po integracji 0.

**Benchmark** (dane SYNTETYCZNE, zamrożony snapshot `lib/contracts/fixtures/benchmark-snapshot.json`, test spójności API = plik = skrypt):

| | Optymalizator | FIFO | Różnica |
|---|---|---|---|
| Obsłużone żądania | 62 | 60 | +2 |
| Obsłużone osoby | **575** | 534 | **+41 (+7,7%)** |
| Osobominuty gry (żądany czas) | 33 480 | 31 020 | +2 460 |
| Nierezerwowalne przydziały | 0 | 0 | |

151 żądań, 1418 slotów, 6 zasobów, 66/66 partycji dziennych z udowodnionym optimum. To **ta sama infrastruktura, zero inwestycji** — różnica wynika wyłącznie z lepszego rozłożenia. Liczby nie są prognozą dla MOSiR; zależą od tego, jak bardzo grupy konkurują o te same sloty.

<details><summary>Zamrożona definicja benchmarku (v0.3)</summary>

| Element | Definicja |
|---|---|
| Zbiór | seed `20261211`, kotwica `2026-12-11` |
| Zegar | chwila zrzutu = kotwica 08:00 Europe/Warsaw — nie zegar serwera |
| Stan | rezerwacje, blokady, zasoby i status obiektów z chwili zrzutu |
| Zakres | [kotwica − 90 dni, kotwica + 14 dni); żądania `OPEN` + `UNFULFILLED` |
| Kandydaci | `EXACT_SLOTS` (tylko całe sloty z `/availability`, ta sama cena co przy HOLD) + `allowedResourceIds` |
| Metryki | `validated` — tylko przydziały zweryfikowane jako rezerwowalne. Osobominuty = liczba osób × **żądany** czas gry |

Wcześniejsze „+3000 osobominut” liczyło długość slotu zamiast żądanego czasu (60 min gry w slocie 90 min = 90) — poprawione, raportowane osobno jako `bookedSlotPersonMinutes`.
</details>

---

## 7. Sterowanie urządzeniami (SPORTGRID CONTROL, ESP32)

- **Prawdziwy sprzęt:** firmware `edge/esp32/sportgrid_control/` — **LED (GPIO 4) = oświetlenie obiektu**, **serwo SG90 (GPIO 18) = zamek** (obsłużone w firmware i backendzie; fizyczne serwo spaliliśmy w trakcie hackathonu, więc na demo działa oświetlenie). Uruchomione na ESP32-S3: polecenia z panelu, ACK i odczyt stanu (commit `f69f75f`). Formalna lista kontrolna `edge/esp32/HARDWARE_VALIDATION.md` (C1–C12) do uzupełnienia wynikami.
- **Protokół:** urządzenie odpytuje `GET /devices/:id/commands/next` co 1 s, heartbeat co 5 s, po wykonaniu `POST …/ack` z odczytem GPIO. Deduplikacja ID poleceń w NVS (zapis **przed** wykonaniem — restart nie powtórzy impulsu). TTL z serwera.
- **Zasady:** jedno polecenie w toku na wyjście (brak wyścigu WŁ/WYŁ), idempotencja po `requestId`, wynik wyłącznie z ACK lub TTL — serwer nigdy nie „udaje” sukcesu. Niezgodność odczytu → `FAILED`.
- **Automatyzacje (prawdziwe, `server/services/automation.ts`)** — trzy wyzwalacze:
  - **Pod rezerwację (`BOOKING`)** — **zapal przy check-inie** (pierwsze potwierdzone przez zamek otwarcie wejścia biletem; slot `checkin:<rezerwacja>`), **zgaś N min (domyślnie 5) po końcu rezerwacji, gdy obiekt jest wolny** (slot `end:<rezerwacja>`). „Wolny” = brak trwającej rezerwacji w strefie urządzenia i żadnej zaczynającej się w ciągu 15 min (bilet działa od startu − 15 min). Nikt nie przyszedł → światło się nie zapala. Okno nadrabiania 15 min po restarcie serwera. Błąd automatyzacji nigdy nie blokuje otwarcia drzwi.
  - **Harmonogram** — wyłączenie o godzinie (Europe/Warsaw, zegar serwera).
  - **Reguła** — wyłączenie, gdy światło pali się dłużej niż N minut, z opcją „nie gaś w trakcie aktywnej rezerwacji”.
  - Każde wykonanie (także pominięte, z powodem) zapisane z unikalnym `(automationId, slotKey)` → brak podwójnego wykonania przy równoległych tickach; wynik wyłącznie z ACK płytki.
- **Szacunek energii:** moc nominalna × czas × cena kWh — oznaczony w UI jako szacunek.
- **Adaptery:** `HTTP_POLL` (ESP32/symulator, token per urządzenie) i `VIRTUAL` (wbudowany mock — demo działa bez sprzętu). Rejestracja płytki z panelu z jednorazowym tokenem i gotowym `config.h`.
- **Symulator** `packages/device-sim` (testy jednostkowe + integracyjne przeciw prawdziwym handlerom) i **licznik wejść OpenCV** `edge/vision/` (anonimowy: HOG + tracker, wysyła tylko kierunek i czas, nie obraz; zweryfikowany na klatkach syntetycznych, nie na prawdziwym nagraniu).

**Panel operatora — co jest na prawdziwych danych, a co jest makietą docelową:**

| Prawdziwe API i baza | Dane demonstracyjne (oznaczone w UI) |
|---|---|
| mapa sieci obiektów i KPI w Centrum dowodzenia (obiekty, rezerwacje dziś, urządzenia online, zdarzenia krytyczne, wykorzystanie okien, przychód 30 dni), sieć obiektów pilotażu, harmonogram, dopasowanie terminów, zdarzenia systemowe, urządzenia ESP32, automatyzacje ESP32, rejestracja urządzeń, kreator obiektu pilotażowego, zdjęcia, raport pilotażu, benchmark | sekcja „Energia, finanse i duże obiekty MOSiR” w Centrum dowodzenia (domyślnie zwinięta: pływalnia, lodowisko, hala, stadion), integracje BACnet/Modbus/MQTT, rekomendacje oszczędności, finanse/ROI, heatmapa obłożenia, incydenty, serwis, użytkownicy |

Makieta pokazuje kierunek rozwoju (jeden panel dla całej infrastruktury MOSiR); w kodzie serwera istnieją adaptery `HTTP_POLL` i `VIRTUAL`.

---

## 8. Bezpieczeństwo i RODO

- **Kody biletów:** CSPRNG, HMAC-SHA256 + AES-256-GCM, nigdy w logach. Klucze wymagane w produkcji.
- **Sesje i tokeny urządzeń:** 32 losowe bajty, w bazie tylko SHA-256, porównanie odporne na timing; token urządzenia związany z `deviceId` (inaczej 403).
- **Uprawnienia:** role `RESIDENT` / `SCHOOL` / `OPERATOR` / `MUNICIPAL` z bazy; macierz uprawnień pokryta testem (`tests/rbac-matrix.test.ts`), szkoła widzi tylko własne obiekty, sprawdzane jest też, co API ujawnia (`tests/exposure.test.ts`).
- **Limity prób** (429): otwarcie 10/min, HOLD/płatność 20/min, bilet 30/min, sterowanie 20/min.
- **Płatności:** żadnych danych kart w systemie (mock operatora płatności), idempotencja.
- **Minimalizacja danych:** szkoła i gmina widzą zanonimizowanych klientów; zdjęcia bez EXIF/GPS; licznik wejść nie przechowuje obrazu ani nie identyfikuje osób; zdarzenia bez sekretów.
- **Blokada trybu demo w produkcji:** logowanie demo i zegar demo wymagają dodatkowo `DEMO_DEPLOYMENT_ACK` i bazy z markerem syntetycznego seeda (`tests/demo-guard.test.ts`).
- **Log zdarzeń** (`Event`): otwarcia, odmowy (z powodem), płatności, wygaśnięcia, zmiany konfiguracji, alerty urządzeń — podstawa ustalenia odpowiedzialności za mienie.

---

## 9. Architektura i model danych

Modularny monolit: **Next.js 15 (App Router) + React 19 + TypeScript + Prisma 6 + PostgreSQL 17**, Zod 4, MapLibre, Tailwind 4.

```
app/(resident)/app        aplikacja mieszkańca (PWA): mapa, ranking, slot, płatność, bilet, furtka
app/(school)/school       panel dyrekcji: harmonogram, zdjęcia, raport
app/(operator)/operator   panel MOSiR (SPORTGRID CONTROL)
app/(municipal)/municipal raport pilotażu i benchmark dla gminy
app/api/v1/**/route.ts    cienkie handlery HTTP (Zod, auth, jednolite błędy)
server/services/*         logika domenowa: availability, bookings, schedule, access, control, automation, optimizer, reports
server/domain/slots.ts    czysta logika slotów — wspólna dla dostępności, HOLD i algorytmu
lib/contracts/*           kontrakt API v1 (typy + schematy Zod), fixtures
packages/optimizer        algorytm dopasowania (czysta funkcja, importowany ze źródła)
packages/device-sim       symulator zamka SmartGate
edge/esp32                firmware ESP32 (sportgrid_control, smartgate)
edge/vision               anonimowy licznik wejść OpenCV
e2e/                      Playwright (osobny pakiet)
```

**Model danych** (`prisma/schema.prisma`), zgodny z modelem z wyzwania:

```
School → Facility (PITCH / HALL / POOL / OTHER) → Zone (ścieżka dostępu) → Device (status, bateria, adapter) → DeviceOutput (LIGHT / SERVO_ACCESS)
       → Resource (EXCLUSIVE / CAPACITY, długość slotu, cena) → ScheduleBlock (OPERATOR / SCHOOL / MAINTENANCE)
Booking (HOLD → CONFIRMED / EXPIRED / CANCELLED / COMPLETED) → Payment (SUCCEEDED / FAILED / REFUNDED) → AccessGrant (kod, ważność, strefy, revokedAt)
AccessCommand / DeviceCommand (REQUESTED → DELIVERED → ACKED / FAILED / EXPIRED)
Event (otwarcia, odmowy, płatności, alerty, audyt) · Automation + AutomationRun · DemandRequest (popyt dla algorytmu) · SportsGroup · User (rola) · FacilityPhoto · CountEvent (anonimowy licznik)
```

Błędy API: `{ "error": { "code", "message", "details?" } }` — 401/403/404/409/410/422/429/503.

---

## 10. Dane testowe

**Pilotaż (syntetyczny, deterministyczny seed `20261211`)** — generator `server/seed/generate.ts` to czysta funkcja `(seed, data) → dane`; ten sam seed daje identyczne dane (test). Każda odpowiedź API ma nagłówek `X-Data-Source: SYNTHETIC_DEMO`.

- **5 obiektów pilotażu:** 2 Orliki (`pitch-01`, `pitch-02`), 2 sale (`hall-01`, `hall-02`), basen (`pool-01`, ratownik), 5 szkół z różnymi regułami (okna MOSiR, weekendy, wyprzedzenie, święta).
- 100 mieszkańców, 20 grup, 90 dni historii + 14 dni przyszłych rezerwacji (~3,2 tys.), lekcje i zajęcia szkolne, płatności, kody, polecenia dostępu, ~5,6 tys. zdarzeń, ~180 żądań popytu.
- **Edge case’y:** Orlik w serwisie, kołowrót basenu offline, niska bateria zamka, zmiana planu szkoły kolidująca z opłaconą rezerwacją (anulowanie + zwrot), porzucone HOLD, pełna sesja basenu, odmowy „zła strefa” i „bilet wygasł”, drzwi otwarte za długo, wygasłe polecenia, klastry konkurencji o ten sam slot.

**Prawdziwe obiekty Lublina** (`npm run db:import-real`, szczegóły: [`docs/REAL_DATA.md`](docs/REAL_DATA.md)) — **29 szkolnych obiektów sportowych** (9 basenów, 10 boisk/Orlików, 10 hal) przy **24 szkołach**: nazwy, adresy i współrzędne z **OpenStreetMap** (ODbL), 15 zdjęć z **Wikimedia Commons** (CC BY-SA, z atrybucją przy każdym zdjęciu). Godziny, ceny i strefy tych obiektów są demonstracyjne i tak oznaczone w UI.

**Fixtures** (`lib/contracts/fixtures/`, commitowane): `seed-export.json` (kształty jak odpowiedzi API), `optimizer-input.json`, `benchmark-snapshot.json`.

---

## 11. Testy

| Zestaw | Co sprawdza |
|---|---|
| **Backend** (Vitest na prawdziwym PostgreSQL, `tests/`) | rezerwacje i współbieżność, dostęp i TTL, harmonogram i uprawnienia szkoły, macierz RBAC, ekspozycja danych, sterowanie ESP32 i automatyzacje, pętla emulatora ESP32, konfiguracja obiektów, import OSM, zdjęcia, jakość seeda, spójność benchmarku, blokada demo |
| **Pakiety** (`node --test`) | optymalizator (w tym wyczerpująca wyrocznia na losowych instancjach), symulator zamka, testy integracyjne przeciw prawdziwym handlerom |
| **E2E** (Playwright: desktop, tablet, mobile) | ścieżka mieszkańca (wyszukanie → obiekt → slot → odrzucona, potem udana płatność → bilet z QR), 409 przy konflikcie slotu, furtka otwiera się dopiero po ACK, konflikt harmonogramu szkoły, panel operatora i dopasowanie vs FIFO, gmina tylko odczyt, przekierowanie bez logowania, pełny przepływ ESP32 (rejestracja, ACK, automatyzacja, awaria, wygaśnięcie, offline), kreator obiektu, brak poziomego scrolla na 375 px |

Ostatni pełny przebieg (11.12.2026): **193/193 backend (Vitest na PostgreSQL), 78/78 testy pakietów (`node --test`), lint i typecheck bez błędów**; E2E: **64/64** (commit `bb0811e`), pętla ESP32 16/16. Po zmianach interfejsu z 11.12 (nowe Centrum dowodzenia, zwinięta sekcja demo) zestawu E2E nie uruchamialiśmy ponownie — test Centrum dowodzenia szuka KPI „Moc sieci teraz”, który jest teraz w zwiniętej sekcji. Uruchomienie: `npm run check` i `npm run test:e2e`.

---

## 12. Praca z AI

Kod powstawał z pomocą modeli AI w podziale na role (kontrakt `00_SHARED_CONTRACT.md`, zadania `01_AGENT_FRONTEND.md`, `02_AGENT_BACKEND.md`, `03_AGENT_ALGORITHMS_IOT.md`). **Za kod odpowiadamy my** — dlatego:

- **Kontrakt przed kodem:** typy i schematy Zod w `lib/contracts/` są jedynym źródłem prawdy dla frontendu, backendu i algorytmu; rozjazd = błąd kompilacji.
- **Testy na prawdziwej bazie, nie na mockach** — współbieżność (`FOR UPDATE`, unikalne indeksy) da się sprawdzić tylko na PostgreSQL.
- **Wyrocznia dla algorytmu:** wynik branch-and-bound porównywany z przeszukaniem wyczerpującym na losowych instancjach.
- **Test spójności:** liczby benchmarku w API, w pliku i w skrypcie algorytmu muszą być identyczne.

**Gdzie AI się myliło (i jak to wyłapaliśmy):**

- **Generator danych** dawał żądaniom basenu 60 min, a basen sprzedaje tylko sesje 45 min — wykryte, bo algorytm nie mógł ich przydzielić; poprawione (3 celowo zostawione jako edge case niewykonalności).
- **Rekordy „z przyszłości”:** płatności i potwierdzenia po chwili zrzutu danych — złapane testem `tests/seed-quality.test.ts`.
- **Zawyżona metryka:** „+3000 osobominut” liczyło długość slotu zamiast czasu gry — prawdziwa różnica to +2460; teraz raportowane osobno.
- **Pewność bez dowodu:** model opisywał funkcje jako „przetestowane”, zanim istniał test — stąd zasada, że sukces urządzenia liczy się wyłącznie z ACK, a w README rozdzielamy to, co prawdziwe, od makiety.
- **Audyt przed oddaniem** (niezależny przegląd kodu) wykazał rozjazdy: różne progi alertu baterii w backendzie (15%) i w UI (20%) — ujednolicone na „poniżej 20%” z PRD; nieaktualne liczby w `edge/VALIDATION_RESULTS.md` — oznaczone jako historyczne; cena 90-min i toru basenu liczona w kliencie inaczej niż kwota w backendzie — opisane w ograniczeniach.

---

## 13. Ograniczenia (uczciwie)

- **Nie zaimplementowane:** kod cykliczny dla klubu (S4), zdjęcie usterki przy check-inie (S5), alert po 5 błędnych kodach z klawiatury (S6), kod serwisowy i passage mode (S7), domofon (S8), powiadomienia i automatyczna propozycja przeniesienia (S3), anulowanie rezerwacji w UI mieszkańca (API istnieje), OAuth Google/Apple, eksport raportu, ceny dynamiczne.
- **Mocki:** płatności (`provider=MOCK`, zwrot = status `REFUNDED`), logowanie w aplikacji mieszkańca (demo), brak integracji ESOK/PSP.
- **Ranking „Polecany”** liczony w kliencie; odległość od stałego punktu demo, nie z GPS.
- **Ceny w aplikacji:** dla sesji 90-min i toru basenu kwota wyświetlana w kliencie może różnić się od kwoty zapisanej w backendzie (backend liczy cenę za slot).
- **Światło pod rezerwację** steruje wyjściami LIGHT urządzeń `HTTP_POLL` (ESP32) w strefach rezerwacji; check-in wymaga otwarcia przez zamek z aplikacji (obiekty z samym QR nie mają check-inu).
- **Okno wyścigu przy otwieraniu:** anulowanie po odebraniu polecenia przez urządzenie (≤ 15 s) oznacza je `FAILED`, ale nie cofnie wykonanego impulsu.
- **Limiter prób** w pamięci procesu — dobry dla jednego węzła, nie dla klastra.
- **ESP32 to prototyp**, nie certyfikowany system kontroli dostępu; domyślna konfiguracja w sieci lokalnej używa HTTP (HTTPS z CA — opcjonalnie). Licznik OpenCV nie był sprawdzony na prawdziwym nagraniu.
- **Personel basenu** modelowany jako okna MOSiR (ratownik w całym oknie).
- HOLD nie jest idempotentny po kluczu (podwójne kliknięcie na zasób na wyłączność → 409 dla drugiego; na basenie limit 3 aktywnych HOLD).
- Szkoła utworzona przez kreator nie ma konta dyrekcji — harmonogram prowadzi operator. Brak usuwania/edycji zasobów i okien (wyłączenie przez `status`).
- `npm run db:seed` czyści bazę — po nim `npm run db:import-real`, żeby wróciły obiekty z OSM.

---

## 14. API v1 — referencja

Wszystkie typy: `lib/contracts/`. `GET /api/v1/meta` zwraca seed, datę kotwicy i tryb zegara.

| Endpoint | Dostęp |
|---|---|
| `GET /me` | sesja |
| `GET /facilities`, `GET /availability`, `GET /schools`, `GET /meta` | publiczne |
| `GET /schedule`, `POST /schedule/blocks` | szkoła (własne obiekty) / operator |
| `POST /bookings/hold` · `POST /bookings/:id/pay` (`Idempotency-Key`) · `GET /bookings/:id/ticket` · `POST /bookings/:id/cancel` · `GET /bookings` | mieszkaniec (własne), szkoła (zanonimizowane), operator |
| `POST /access/unlock` (202) · `GET /access/commands/:id` | właściciel rezerwacji; operator — serwo przez CONTROL, z audytem |
| `GET /devices` · `GET /events` | operator; szkoła — własne; mieszkaniec — urządzenia swojego biletu |
| `GET /devices/:id/config` · `GET /devices/:id/commands/next[?v=2]` · `POST …/commands/:commandId/ack` · `POST /devices/:id/heartbeat` · `POST /devices/:id/count-events` | token urządzenia |
| `/control/*` (urządzenia, wyjścia GPIO, polecenia, automatyzacje, energia) · `PATCH /admin/devices/:id` | operator |
| `POST /optimizer/recommend` · `GET /optimizer/requests` · `GET /optimizer/benchmark` | operator; gmina — odczyt |
| `GET /reports/summary` | operator, gmina, szkoła (własne) |
| `GET /groups`, `POST /auth/demo-login`, `GET /auth/demo-accounts`, `POST /auth/logout` | jw. |
| `POST /admin/schools` · `POST /admin/facilities` · `PATCH /admin/facilities/:id` · `POST /admin/facilities/:id/{zones,resources,opening-hours,devices}` · `POST /admin/devices/:id/token` | tylko operator |

### Konfiguracja nowego obiektu (bez zmian w kodzie)

1. `POST /admin/schools` — szkoła z regułami (okna, wyprzedzenie, święta).
2. `POST /admin/facilities` — obiekt (`PITCH`/`HALL`/`POOL`/`OTHER`), reguły (limit osób, nadzór personelu, bufor, `INSTANT`/`GROUPS_ONLY`), dostępność OzN, strefy. Startuje jako `DISABLED`.
3. `POST /admin/facilities/:id/resources` — zasób `EXCLUSIVE`/`CAPACITY`, długość slotu, pojemność, cena, sporty, wymagane strefy.
4. `POST /admin/facilities/:id/opening-hours` — tygodniowe okna MOSiR (≤ 92 dni), idempotentne, nakładanie → 409.
5. `POST /admin/facilities/:id/devices` — urządzenie w strefie; token zwracany **jednorazowo** (w bazie hash).
6. `PATCH /admin/facilities/:id {"status":"ACTIVE"}` — od tej chwili dostępność, HOLD, płatność, bilet i otwieranie działają tą samą ścieżką co dla obiektów z seeda.

Każda zmiana zapisuje zdarzenie audytowe (`FACILITY_CREATED`, `RESOURCE_CREATED`, `OPENING_HOURS_SET`, `DEVICE_PROVISIONED`, …).
