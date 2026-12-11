# SPORTGRID — sport po dzwonku

Rezerwacje i dopasowanie terminów w **małych obiektach przyszkolnych** (Orliki, sale gimnastyczne, basen szkolny) po lekcjach — MOSiR jako operator, szkoła z pierwszeństwem. Techni Code Camp #7, MOSiR × Techni Schools.

> **Wszystkie dane są SYNTETYCZNE** (deterministyczny seed, fikcyjne szkoły, adresy, ceny, osoby). Nie są to dane ani statystyki MOSiR ani żadnej szkoły. API oznacza każdą odpowiedź nagłówkiem `X-Data-Source: SYNTHETIC_DEMO`, a `GET /api/v1/meta` zwraca seed, datę kotwicy i tryb zegara.

## Szybki start (czysty checkout)

Wymagania: Node ≥ 22.18, Docker (PostgreSQL 17 w kontenerze). Bez kluczy API i zewnętrznych usług.

```bash
cp .env.example .env   # zamrożone: SEED_DEMO_DATE=2026-12-11, DEMO_CLOCK_START=2026-12-11T10:00+01:00
npm ci
npm run setup          # docker compose up --wait (Postgres :5433) + migracje + seed
npm run dev            # http://localhost:3000  (API: /api/v1)
npm run check          # typecheck + lint + wszystkie testy (backend, integracje, pakiety)
# E2E (Playwright, Agent 1) — jednorazowo: npm --prefix e2e ci && npx --prefix e2e playwright install chromium
npm run test:e2e       # izolowane: baza sportgrid_e2e, build .next-e2e, serwer :3200, zegar scenariusza B
```

| Komenda | Co robi |
|---|---|
| `npm run demo [-- A/B/D] [--sim]` | **Jedna komenda demo**: baza → migracje → reset → build produkcyjny → serwer :3000 z zegarem scenariusza → kontrola `/meta`. |
| `npm run demo:reset` | **Reset przed demo** (tylko lokalna baza): migracje → seed z kotwicą `2026-12-11` (lub `SEED_DEMO_DATE`) → eksport JSON + `benchmark-snapshot.json` → ściągawka. Powtarzalny, deterministyczny. |
| `npm run test:e2e [-- <args playwright>]` | Playwright na **osobnej** bazie (`sportgrid_e2e`), osobnym katalogu builda (`.next-e2e`) i porcie (3200) z zegarem demo — nie dotyka bazy dev ani działającego `next dev`. `E2E_CLOCK`, `E2E_PORT`, `E2E_SKIP_BUILD=1`. |
| `npm run db:seed` | Czyści i wypełnia bazę zbiorem demo. Data kotwicy: `SEED_DEMO_DATE` (w `.env.example` zamrożona na 2026-12-11). |
| `npm run db:reset` | Reset schematu + seed. |
| `npm run db:export` | Eksport JSON (patrz „Wspólny zbiór danych”). `-- --full` — pełne 90+14 dni. |
| `npm run demo:info` | Ściągawka: konta, rezerwacje konta demo, gotowe `DEMO_CLOCK_START` dla scenariuszy, urządzenia. |
| `npm run sim [-- <deviceId>]` | Symulator SmartGate (Agent 3) przeciw lokalnemu API z tokenem z `.secrets/` (domyślnie `dev-hall-01-entrance`, `SIM_API_BASE_URL` domyślnie `http://localhost:3000`). |
| `npm test` | Vitest na **prawdziwym PostgreSQL** (backend + testy integracyjne pakietów `*.itest.ts`) **oraz** testy jednostkowe pakietów (`node --test`, `*.unit.ts`). Równoległe przebiegi czekają na blokadę doradczą bazy testowej. |
| `npm run check` | typecheck (root + oba pakiety) + lint + `npm test`. `npm run build` — build produkcyjny (obok działającego `next dev`: `NEXT_DIST_DIR=.next-build npm run build`). |

## Wspólny zbiór danych dla wszystkich agentów

`lib/contracts/fixtures/` (commitowane, deterministyczne — dwa niezależne seedy dają identyczne pliki):

- `seed-export.json` — kształty dokładnie jak odpowiedzi API (te same mappery): obiekty, szkoły, grupy, użytkownicy (bez maili), urządzenia, popyt w całości; rezerwacje, bloki i zdarzenia w oknie kotwica ±14 dni. Do mocków UI i E2E bez bazy.
- `optimizer-input.json` — pełny `OptimizerInput` benchmarku (151 żądań, 1418 slotów): `node packages/optimizer/scripts/benchmark.ts --input lib/contracts/fixtures/optimizer-input.json`.
- `benchmark-snapshot.json` — wynik `GET /optimizer/benchmark` dla tego zbioru (bez czasów wykonania). Test `tests/benchmark-consistency.test.ts` sprawdza, że API = ten plik = skrypt Agenta 3.

Regeneracja: `npm run demo:reset` (zawiera eksport). Bez naruszania bazy dev: `DATABASE_URL=…/sportgrid_fixtures SEED_TOKENS_FILE=.secrets/device-tokens.fixtures.json npm run demo:reset`.

### Korekty danych (10.12.2026)

- **Basen:** 30 historycznych żądań pływania miało 60 min, a basen oferuje wyłącznie sesje 45 min (błąd generatora: każdy zasób inny niż 90-min dostawał 60 min). Teraz czas żądania = długość slotu zasobu (sala 90 min: 90 lub 60). **Celowo** pozostawiono 3 żądania 60 min (2 × `UNFULFILLED`/`DURATION_EXCEEDS_SESSION`, 1 × `OPEN`) jako edge case niewykonalności — `summary.intentionallyImpossibleRequests = 3`.
- **Rekordy „z przyszłości”:** 5 rezerwacji utworzonych dokładnie w chwili zrzutu dawało potwierdzenia i płatności po niej, 1 planowany blok szkoły miał `createdAt` po zrzucie. Poprawione bez dodatkowego losowania (reszta zbioru bez zmian); test `tests/seed-quality.test.ts` pilnuje, że żadna tabela nie ma rekordów po chwili zrzutu.
- Korekty nie dostrajają wyników algorytmu — oba podejścia (optymalizator i FIFO) dostały te same, poprawione żądania.

### Zegar

Chwila zrzutu seeda = kotwica 08:00 Europe/Warsaw (`/meta.snapshotAt`). Zegar serwera w demo (`DEMO_CLOCK_START`) musi być po niej — inaczej część historii wyglądałaby na przyszłość (`/meta.clockBeforeSnapshot = true`; `/events` i tak nie zwraca zdarzeń po zegarze serwera). Benchmark NIE używa zegara serwera — patrz „Algorytm alokacji”.

## Scenariusze demo (deterministyczne)

Przygotowanie: `npm run demo:reset`, potem `npm run demo:info` podaje dokładne wartości. Zegar demo ustawia się w `.env` (`DEMO_CLOCK_START=...`) i wymaga restartu serwera; `/api/v1/meta` pokazuje `clockMode: "DEMO_OFFSET"`.

| Scen. | Konto | Co pokazać | Zegar |
|---|---|---|---|
| A | `res-001` | obiekt → slot → hold (15 min, licznik z serwera) → płatność mock (FAILURE, potem SUCCESS) → bilet; operator widzi zdarzenia | dowolny (realny) |
| B | `res-001` | rezerwacja sali SP 104 (15.12, 18:30) → „Otwórz wejście” → 202 → ACK → „czujnik potwierdza otwarcie”; strefa fitness → odmowa `WRONG_ZONE` | `2026-12-15T17:25:00.000Z` |
| B + symulator | `res-001` | jak B, ale zamek obsługuje proces symulatora: `SEED_HTTP_POLL_DEVICES=dev-hall-02-entrance npm run demo:reset`, serwer, potem `npm run sim -- dev-hall-02-entrance` | jw. |
| C | `operator-01` | „Dopasowanie terminów”: `GET /optimizer/requests?status=OPEN` → `POST /optimizer/recommend` → rekomendacja → zwykły hold; benchmark `GET /optimizer/benchmark` (metryki `validated`) | dowolny |
| D | `res-001` | basen 16.12, 17:00 — kołowrót w awarii → 503, plan B, zdarzenie CRITICAL; brak fałszywego sukcesu | `2026-12-16T15:55:00.000Z` |
| Szkoła | `school-04-admin` | harmonogram, blok w wolnym terminie (slot znika u mieszkańca), blok na potwierdzoną rezerwację → 409 z listą ID; anulowana rezerwacja `res-001` 14.12 (zmiana planu szkoły, zwrot mock) | dowolny |

| Konfiguracja | `operator-01` | nowy obiekt bez zmian w kodzie: szkoła → obiekt + strefy → zasób → godziny → urządzenia → aktywacja (API `/admin/*`, UI Agenta 1 w `/operator/facilities`) | dowolny |

Fizyczny ESP32: firmware w `edge/esp32/` (Agent 3) — **nieprzetestowany na sprzęcie**. Ścieżka sprzętowa używa tego samego device API co symulator (przetestowanego); tokeny per urządzenie przez `DEVICE_TOKEN_<ID>`, `.secrets/device-tokens.json` lub `POST /admin/devices/:id/token`. Licznik OpenCV (`edge/vision/`) — niezweryfikowany na prawdziwym nagraniu (wg dokumentacji Agenta 3).

### Runbook demo — jedna komenda (produkcyjny build, lokalnie, bez zewnętrznych usług)

```bash
git clone … && cd SportGrid && cp .env.example .env && npm ci     # raz; Docker uruchomiony
npm run demo            # scenariusz A (2026-12-11 10:00): rezerwacja, płatność, bilet, szkoła, dopasowanie, konfiguracja
npm run demo -- B       # scenariusz B (15.12 18:25): otwarcie wejścia res-001 -> ACK
npm run demo -- D       # scenariusz D (16.12 16:55): awaria kołowrotu basenu -> plan B
npm run demo -- B --sim # B, zamek obsługuje proces symulatora Agenta 3 (HTTP_POLL)
```

`npm run demo`: baza (`docker compose up --wait`) → migracje → **reset** do zamrożonego seeda → build produkcyjny (`.next-demo`) → `next start` na :3000 z zegarem scenariusza → kontrola `/api/v1/meta` (`clockMode=DEMO_OFFSET`, `clockBeforeSnapshot=false`, `anchorDate=2026-12-11`). Ctrl+C zatrzymuje. Opcje: `--no-reset`, `--skip-build` (szybki restart, ≈ 10 s), `DEMO_PORT`.

Reset w trakcie prezentacji: Ctrl+C → `npm run demo -- <scenariusz> --skip-build` (reset danych + start). Sam reset bez serwera: `npm run demo:reset`.

Zapas przed wejściem: `npm run check` i `npm run test:e2e`. Plain `npm start` **nie** włącza trybu demo (patrz „Ograniczenia” — blokada produkcyjna).

## Konta demo

Logowanie demo jednym kliknięciem (`DEMO_MODE=true`): `POST /api/v1/auth/demo-login {"userId": "..."}` → cookie httpOnly `sg_session` (oraz token do `Authorization: Bearer` dla klientów API/E2E). Rola zawsze z bazy, nigdy z żądania. Lista do ekranu wyboru: `GET /api/v1/auth/demo-accounts`.

| userId | Rola | Do czego |
|---|---|---|
| `res-001` | RESIDENT | Anna K. — rezerwacje, bilet, otwarcie, anulowana rezerwacja przez zmianę planu szkoły |
| `res-002` | RESIDENT | lider grupy `grp-01` (futsal) — może rezerwować salę LO 103 (tylko grupy) |
| `school-04-admin` | SCHOOL | dyrekcja SP 104 (sala `hall-02`) — harmonogram, blokady, konflikt 409 |
| `operator-01` | OPERATOR | dyspozytor MOSiR — wszystko, optymalizator, urządzenia, zdarzenia |
| `municipal-01` | MUNICIPAL | gmina — tylko raporty i benchmark (odczyt) |

## Zbiór danych demo (seed `20261211`)

Generator `server/seed/generate.ts` to czysta funkcja `(seed, dataKotwicy) → dane` z PRNG mulberry32 — ten sam seed i data dają identyczne dane (test). Sekrety (kody biletów, tokeny urządzeń) generuje osobno CSPRNG przy zapisie.

- 5 fikcyjnych szkół z różnymi regułami (godziny okna MOSiR, weekendy, minimalne wyprzedzenie, święta), 5 obiektów: `pitch-01`, `pitch-02` (2 Orliki), `hall-01`, `hall-02` (2 sale), `pool-01` (basen, ratownik), 6 zasobów (`EXCLUSIVE` / `CAPACITY`), strefy, dostępność OzN.
- 100 mieszkańców, 20 grup, 90 dni historii + 14 dni przyszłych rezerwacji (~3,2 tys.), lekcje i chronione zajęcia szkolne, okna MOSiR, płatności mock, granty, komendy dostępu, ~5,6 tys. zdarzeń, anonimowe zdarzenia licznika basenu.
- ~180 żądań popytu (`DemandRequest`): niezaspokojone historyczne, otwarte na 14 dni, zaspokojone, wycofane.
- Edge case’y: Orlik `pitch-02` w serwisie; kołowrót basenu w awarii (offline); niska bateria zamka; zmiana harmonogramu szkoły kolidująca z potwierdzonymi rezerwacjami (anulowanie + zwrot mock); porzucone HOLD; pełna i prawie pełna sesja basenu; odmowy „zła strefa” i „bilet wygasł”; drzwi otwarte za długo; wygasłe/nieudane komendy; za duże grupy, za niski budżet, obiekt zamknięty; **klastry konkurencji** (grupa elastyczna i grupa o sztywnej godzinie chcą tego samego slotu — wynik przydziału nie jest w danych, liczy go algorytm).

## Architektura

Modularny monolit: Next.js 15 (App Router) + TypeScript + Prisma 6 + PostgreSQL 17.

```
app/api/v1/**/route.ts   cienkie handlery HTTP (Zod, auth, jednolite błędy)
server/services/*         logika domenowa (availability, bookings, schedule, access, optimizer, reports, catalog)
server/domain/slots.ts    czysta logika slotów — współdzielona przez /availability, hold i optymalizator
server/seed/*             deterministyczny generator + zapis
lib/contracts/*           typy kontraktu v1 (wspólne dla wszystkich agentów), schematy Zod, stałe ID
packages/optimizer        algorytm alokacji (Agent 3) — importowany ze źródła, backend go nie duplikuje
packages/device-sim       symulator SmartGate (Agent 3)
```

**Spójność rezerwacji.** Każdy zapis zmieniający zajętość zasobu (hold, blok harmonogramu) idzie przez `withResourceLock` — transakcja + `SELECT … FOR UPDATE` na wierszu zasobu, więc żądania na ten sam zasób są serializowane. Zajętość liczona z bazy (CONFIRMED/COMPLETED + HOLD przed `holdExpiresAt`), nie z cache. Płatność i anulowanie blokują wiersz rezerwacji; częściowy unikalny indeks gwarantuje najwyżej jedną udaną płatność na rezerwację. Testy: równoczesne hold na EXCLUSIVE (jeden zwycięzca), 12 równoczesnych hold na basen (limit nieprzekroczony), równoczesne płatności.

**Dostępność.** Siatka slotów z okien MOSiR (`OPERATOR`): co `duration + bufor` od początku okna. Blokady `SCHOOL`/`MAINTENANCE` mają pierwszeństwo (z buforem). Przedziały `[start, end)`, UTC w bazie, Europe/Warsaw w regułach (DST obsłużone). HOLD wygasa po 15 min **leniwie** (przy odczycie/zapisie) — poprawność nie zależy od crona.

**Bilety i dostęp.** Kod biletu z CSPRNG; w bazie HMAC (weryfikacja) + AES-256-GCM (ponowne pokazanie właścicielowi); nigdy w logach/zdarzeniach. `POST /access/unlock` sprawdza: właściciela, CONFIRMED, okno ważności, odwołanie, obiekt, strefę, aktualną blokadę szkoły, online urządzenia → tworzy **jednorazową komendę z TTL 15 s** (idempotentną po `requestId`). Sukces dopiero po ACK. Przed wydaniem komendy urządzeniu grant jest sprawdzany ponownie; anulowanie zamienia oczekujące komendy w `FAILED`. ACK idempotentny; ACK po TTL → 410. Stan czujnika drzwi (`doorState`, `reportedDoorState`) przechowywany osobno od ACK impulsu.

**Urządzenia.** Dwa adaptery: `HTTP_POLL` — prawdziwe urządzenie/symulator z tokenem per urządzenie (w bazie tylko sha256, token ograniczony do `deviceId`); `VIRTUAL` — wbudowany mock adapter (ACK po ~1,2 s, przetwarzany leniwie), dzięki któremu demo działa bez sprzętu. `SEED_HTTP_POLL_DEVICES=dev-hall-02-entrance` przełącza wybrane urządzenia na symulator/ESP32. Tokeny: `.secrets/device-tokens.json` (gitignored) lub `DEVICE_TOKEN_<ID>` w env.

**Zegar demo.** `DEMO_CLOCK_START` (tylko przy `DEMO_MODE=true`): czas serwera startuje od podanej chwili i płynie normalnie — pozwala w południe pokazać wieczorny slot bez łamania reguł. Ustawiany wyłącznie w env serwera; `/meta.clockMode = "DEMO_OFFSET"`, by UI mógł to oznaczyć. `npm run demo:info` podaje gotowe wartości dla scenariuszy B i D.

## API v1 (`/api/v1`)

Błędy: `{ "error": { "code", "message", "details?" } }` — 401/403/404/409/410/422/429/503 zgodnie z kontraktem. Wszystkie typy: `lib/contracts/`.

| Endpoint | Dostęp |
|---|---|
| `GET /me` | sesja |
| `GET /facilities`, `GET /availability`, `GET /schools`*, `GET /meta`* | publiczne |
| `GET /schedule`, `POST /schedule/blocks` | szkoła (własne obiekty) / operator |
| `POST /bookings/hold` · `POST /bookings/:id/pay` (`Idempotency-Key`) · `GET /bookings/:id/ticket` · `POST /bookings/:id/cancel` · `GET /bookings` | mieszkaniec (własne), szkoła (zanonimizowane), operator |
| `POST /access/unlock` (202) · `GET /access/commands/:id` | właściciel rezerwacji; operator — tylko serwo SERVO_ACCESS przez CONTROL, z audytem |
| `GET /devices/:id/config` · `GET …/commands/next?v=2` (polecenia wyjść ESP32) | token urządzenia |
| `/control/*` (urządzenia ESP32, wyjścia GPIO, polecenia, automatyzacje, szacunek energii) · `PATCH /admin/devices/:id` | operator |
| `GET /devices` · `GET /events` | operator; szkoła — własne; mieszkaniec — urządzenia swojego biletu |
| `GET /devices/:id/commands/next` · `POST …/commands/:commandId/ack` · `POST /devices/:id/heartbeat` · `POST /devices/:id/count-events` | token urządzenia |
| `POST /optimizer/recommend` | operator |
| `GET /optimizer/requests`* · `GET /optimizer/benchmark`* · `GET /reports/summary`* | operator, gmina (odczyt); raport też szkoła |
| `GET /groups`*, `POST /auth/demo-login`*, `GET /auth/demo-accounts`*, `POST /auth/logout`* | jw. |
| `POST /admin/schools` · `POST /admin/facilities` · `PATCH /admin/facilities/:id` · `POST /admin/facilities/:id/zones` · `…/resources` · `…/opening-hours` · `…/devices` · `POST /admin/devices/:id/token`** | tylko operator |

\* addytywne rozszerzenia v0.2 (nie łamią v1).

## Algorytm alokacji (integracja z `packages/optimizer`)

Backend buduje `OptimizerInput` z **aktualnej** bazy (wolne sloty po odjęciu szkoły/serwisu/rezerwacji, zasoby, okna ratownika) i wywołuje czystą funkcję Agenta 3. Rekomendacje są **read-only**; zatwierdzenie zawsze przez zwykłe `POST /bookings/hold` (ponowna kontrola + blokada). Test integracyjny rezerwuje rekomendacje przez hold.

Rezerwowalność: adapter wywołuje algorytm w trybie `slotMode: "EXACT_SLOTS"` — kandydatem jest wyłącznie cały slot z `/availability` (ta sama cena co przy hold) — oraz przekazuje `allowedResourceIds` (osoba bez grupy nie dostaje obiektu „tylko dla grup”). FIFO korzysta z tych samych kandydatów. Dodatkowo każda odpowiedź przechodzi niezależny walidator `alignToSlots` (cały wolny slot, jeden przydział na slot EXCLUSIVE, suma osób ≤ pojemność CAPACITY); pole `alignment` raportuje odrzucenia — po integracji 0. Test integracyjny Agenta 3 rezerwuje **każdą** rekomendację (i baseline FIFO) przez hold + płatność.

Benchmark `GET /optimizer/benchmark` (domyślnie cały zbiór 90+14 dni) uruchamia `runBenchmark` z pakietu: optymalizator per dzień vs FIFO globalnie, te same żądania (`OPEN` + `UNFULFILLED`), sloty i ograniczenia. **Metryki końcowe to `validated`** — liczą wyłącznie przydziały zweryfikowane przez backend jako rezerwowalne. Liczony na żywo przy każdym wywołaniu — nie wpisujcie wyników na sztywno. Dla historii to symulacja kontrfaktyczna („jak można było przydzielić zgłoszony popyt do faktycznie wolnych slotów”), nie prognoza.

**Zamrożona definicja (v0.3)** — identyczna w API, fixtures, UI i skrypcie Agenta 3:

| Element | Definicja |
|---|---|
| Zbiór | seed `20261211`, kotwica `2026-12-11` (SeedInfo) |
| Zegar | chwila zrzutu = kotwica 08:00 Europe/Warsaw — **nie** zegar serwera |
| Stan | rezerwacje, blokady i zasoby utworzone do chwili zrzutu, w stanie z tej chwili (demo/E2E/nowe obiekty nie zmieniają wyniku) |
| Zakres i żądania | [kotwica − 90 dni, kotwica + 14 dni); `OPEN` + `UNFULFILLED` z `earliestStart` w zakresie |
| Kandydaci | `EXACT_SLOTS` + `allowedResourceIds`; limit węzłów deterministyczny (limit czasu 120 s, by wynik nie zależał od maszyny) |
| Metryki końcowe | `validated` (tylko rezerwowalne). Osobo-minuty = partySize × **żądany** czas gry. Uczestnicy = suma partySize |

Wynik (dane SYNTETYCZNE, `benchmark-snapshot.json`): 151 żądań (64 `OPEN` + 87 `UNFULFILLED`), 1418 slotów, 6 zasobów — optymalizator **62**, FIFO **60** (+2 żądania), uczestnicy **575** vs **534** (+41), osobo-minuty gry **33 480** vs **31 020** (+2 460); 0 przydziałów nierezerwowalnych, 66/66 partycji dziennych z udowodnionym optimum (względem zbioru kandydatów). Wcześniejsze „+3000” to te same przydziały liczone długością slotu (60 min gry w slocie 90 min = 90) — teraz raportowane osobno jako `bookedSlotPersonMinutes` w skrypcie Agenta 3. `/optimizer/recommend` jest operacyjne (żywy zegar i stan), więc jego liczby różnią się od benchmarku z definicji. Różnica optymalizator−FIFO jest umiarkowana i zależy od konkurencji o te same sloty — to nie jest prognoza dla MOSiR.

### Konfiguracja nowego obiektu (v0.3, bez zmian w kodzie)

Kolejność (schematy Zod: `lib/contracts/api.ts`, sekcja „Konfiguracja obiektów”; test: `tests/facility-config.test.ts`):

1. `POST /admin/schools` — szkoła-gospodarz z regułami (okna, wyprzedzenie, święta).
2. `POST /admin/facilities` — obiekt (`kind`: PITCH/HALL/POOL/**OTHER**), reguły (limit osób, nadzór `requiresStaff`, bufor, `INSTANT`/`GROUPS_ONLY`), dostępność OzN, strefy dostępu. Startuje jako `DISABLED`.
3. `POST /admin/facilities/:id/resources` — zasób: `EXCLUSIVE`/`CAPACITY`, długość slotu (15–240 min), pojemność (≤ limit obiektu), cena (grosze), sporty (kody wielkimi literami, np. `TENNIS`), wymagane strefy (tylko z tego obiektu).
4. `POST /admin/facilities/:id/opening-hours` — tygodniowe okna (np. pn–pt 16:00–20:00) materializowane jako okna MOSiR na ≤ 92 dni; idempotentne, nakładanie → 409. Przy `requiresStaff` okna = dyżur personelu.
5. `POST /admin/facilities/:id/devices` — urządzenie w strefie; `HTTP_POLL` zwraca `deviceToken` **jednorazowo** (w bazie tylko hash), rotacja: `POST /admin/devices/:id/token`.
6. `PATCH /admin/facilities/:id {"status":"ACTIVE"}` — tylko gdy są zasoby i godziny. Od tej chwili dostępność, hold, płatność, bilet i otwieranie działają tą samą ścieżką co dla obiektów z seeda.

Każda zmiana zapisuje zdarzenie audytowe (`FACILITY_CREATED`, `RESOURCE_CREATED`, `OPENING_HOURS_SET`, `DEVICE_PROVISIONED`, …). Migracja addytywna (`FacilityKind.OTHER`, `createdAt` dla obiektu/zasobu) — istniejące dane i zachowanie bez zmian. Brak usuwania/edycji zasobów i okien (MVP) — wyłączenie przez `status`.

## Ograniczenia i kompromisy (uczciwie)

- Okno wyścigu przy otwieraniu: anulowanie po odebraniu komendy przez urządzenie (≤ TTL 15 s) oznacza ją jako `FAILED`, ale nie cofnie impulsu już wykonanego. Brak atomowego fizycznego odwołania.
- Urządzenie offline nie otrzyma komendy; TTL wygasa — brak fałszywego sukcesu, UI pokazuje plan B. Ewakuacja zawsze niezależna od aplikacji. ESP32 to prototyp, nie certyfikowany system kontroli dostępu.
- Limiter prób (429) jest w pamięci procesu — wystarczający dla demo na jednym węźle, nie dla klastra.
- Płatności to mock (`provider=MOCK`), zwroty rejestrowane jako status `REFUNDED`. Brak integracji ESOK/PSP.
- Personel basenu modelowany jako okna MOSiR (ratownik na dyżurze w całym oknie).
- Licznik wejść to szacunek/alert dla operatora — nie blokuje wejścia, nie identyfikuje osób.
- `DEMO_MODE=true` pozwala zalogować się jako dowolne konto z bazy (wszystkie są syntetyczne). **Blokada produkcyjna:** przy `NODE_ENV=production` tryb demo (logowanie demo i zegar demo) wymaga dodatkowo `DEMO_DEPLOYMENT_ACK=synthetic-local-demo` — ustawiają je wyłącznie `npm run demo` i `npm run test:e2e`, nie `.env.example`. Demo-login działa tylko na bazie z markerem syntetycznego seeda (`SeedInfo`), a w produkcji bez demo odrzucane są deweloperskie sekrety z `.env.example`. Zweryfikowane testem (`tests/demo-guard.test.ts`) i na żywym `next start` (404 + ostrzeżenie w logu).
- Hold nie jest idempotentny po kluczu (podwójne kliknięcie na EXCLUSIVE kończy się 409 dla drugiego żądania, na basenie mogą powstać dwie blokady tego samego użytkownika — limit 3 aktywnych).
- Testowane: logika symulatora Agenta 3 przeciw prawdziwym handlerom (in-process) oraz osobne procesy serwer + symulator po HTTP na localhost. **Nie testowano fizycznego ESP32 ani HTTPS z certyfikatem w sieci demo.**
- Windows: przy działającym `next dev` `prisma generate` (postinstall) może zgłosić `EPERM` (zablokowany plik silnika) — zatrzymaj serwer i powtórz `npm install`.
- Firmware ESP32 (`edge/esp32/`) i licznik OpenCV (`edge/vision/`) istnieją, ale **nie były uruchomione na fizycznym sprzęcie ani na prawdziwym nagraniu**. Zweryfikowany jest wyłącznie symulator i device API.
- Benchmark zamraża zasoby, rezerwacje, blokady **i status obiektów** na chwilę zrzutu (status z `SeedInfo`); obiekty utworzone później w nim nie występują — z definicji (działają w dostępności, rezerwacji, `/recommend` i dostępie).
- Szkoła utworzona przez konfigurację nie ma konta dyrekcji (rola `SCHOOL`) — tworzenie kont jest poza zakresem MVP; harmonogram takiego obiektu prowadzi operator.
- Konfiguracja obiektów (MVP): tworzenie i zmiana statusu/reguł; brak usuwania i edycji zasobów/okien.
- `POST /bookings/hold` zwraca **201 Created** (kontrakt nie określa kodu; klient UI używa `res.ok`).
