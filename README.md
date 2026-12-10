# SPORTGRID — sport po dzwonku

Rezerwacje i dopasowanie terminów w **małych obiektach przyszkolnych** (Orliki, sale gimnastyczne, basen szkolny) po lekcjach — MOSiR jako operator, szkoła z pierwszeństwem. Techni Code Camp #7, MOSiR × Techni Schools.

> **Wszystkie dane są SYNTETYCZNE** (deterministyczny seed, fikcyjne szkoły, adresy, ceny, osoby). Nie są to dane ani statystyki MOSiR ani żadnej szkoły. API oznacza każdą odpowiedź nagłówkiem `X-Data-Source: SYNTHETIC_DEMO`, a `GET /api/v1/meta` zwraca seed, datę kotwicy i tryb zegara.

## Szybki start (czysty checkout)

Wymagania: Node ≥ 22.18, Docker (PostgreSQL 17 w kontenerze). Bez kluczy API i zewnętrznych usług.

```bash
cp .env.example .env
npm ci
npm run setup          # docker compose up --wait (Postgres :5433) + migracje + seed
npm run dev            # http://localhost:3000  (API: /api/v1)
npm run check          # typecheck + lint + wszystkie testy
```

| Komenda | Co robi |
|---|---|
| `npm run demo:reset` | **Reset przed demo** (tylko lokalna baza): migracje → seed z kotwicą `2026-12-11` (lub `SEED_DEMO_DATE`) → eksport JSON → ściągawka. Powtarzalny, deterministyczny. |
| `npm run db:seed` | Czyści i wypełnia bazę zbiorem demo. Data kotwicy: `SEED_DEMO_DATE` (domyślnie dziś). |
| `npm run db:reset` | Reset schematu + seed. |
| `npm run db:export` | Eksport JSON (patrz „Wspólny zbiór danych”). `-- --full` — pełne 90+14 dni. |
| `npm run demo:info` | Ściągawka: konta, rezerwacje konta demo, gotowe `DEMO_CLOCK_START` dla scenariuszy, urządzenia. |
| `npm run sim [-- <deviceId>]` | Symulator SmartGate (Agent 3) przeciw lokalnemu API z tokenem z `.secrets/` (domyślnie `dev-hall-01-entrance`, `SIM_API_BASE_URL` domyślnie `http://localhost:3000`). |
| `npm test` | Vitest na **prawdziwym PostgreSQL** (backend + testy integracyjne pakietów `*.itest.ts`) **oraz** testy jednostkowe pakietów (`node --test`, `*.unit.ts`). Równoległe przebiegi czekają na blokadę doradczą bazy testowej. |
| `npm run check` | typecheck (root + oba pakiety) + lint + `npm test`. `npm run build` — build produkcyjny (obok działającego `next dev`: `NEXT_DIST_DIR=.next-build npm run build`). |

## Wspólny zbiór danych dla wszystkich agentów

`lib/contracts/fixtures/` (commitowane, deterministyczne — dwa niezależne seedy dają identyczne pliki):

- `seed-export.json` — kształty dokładnie jak odpowiedzi API (te same mappery): obiekty, szkoły, grupy, użytkownicy (bez maili), urządzenia, popyt w całości; rezerwacje, bloki i zdarzenia w oknie kotwica ±14 dni. Do mocków UI i E2E bez bazy.
- `optimizer-input.json` — pełny `OptimizerInput` benchmarku (148 żądań, 1418 slotów): `node packages/optimizer/scripts/benchmark.ts --input lib/contracts/fixtures/optimizer-input.json`.

Regeneracja: `npm run demo:reset` (zawiera eksport).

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

Fizyczny ESP32: **nieprzetestowany** w tym repo (brak firmware w `edge/`). Ścieżka sprzętowa używa tego samego device API co symulator; tokeny per urządzenie przez `DEVICE_TOKEN_<ID>` lub `.secrets/device-tokens.json`.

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
| `POST /access/unlock` (202) · `GET /access/commands/:id` | właściciel rezerwacji / operator |
| `GET /devices` · `GET /events` | operator; szkoła — własne; mieszkaniec — urządzenia swojego biletu |
| `GET /devices/:id/commands/next` · `POST …/commands/:commandId/ack` · `POST /devices/:id/heartbeat` · `POST /devices/:id/count-events` | token urządzenia |
| `POST /optimizer/recommend` | operator |
| `GET /optimizer/requests`* · `GET /optimizer/benchmark`* · `GET /reports/summary`* | operator, gmina (odczyt); raport też szkoła |
| `GET /groups`*, `POST /auth/demo-login`*, `GET /auth/demo-accounts`*, `POST /auth/logout`* | jw. |

\* addytywne rozszerzenia v0.2 (nie łamią v1).

## Algorytm alokacji (integracja z `packages/optimizer`)

Backend buduje `OptimizerInput` z **aktualnej** bazy (wolne sloty po odjęciu szkoły/serwisu/rezerwacji, zasoby, okna ratownika) i wywołuje czystą funkcję Agenta 3. Rekomendacje są **read-only**; zatwierdzenie zawsze przez zwykłe `POST /bookings/hold` (ponowna kontrola + blokada). Test integracyjny rezerwuje rekomendacje przez hold.

Rezerwowalność: adapter wywołuje algorytm w trybie `slotMode: "EXACT_SLOTS"` — kandydatem jest wyłącznie cały slot z `/availability` (ta sama cena co przy hold) — oraz przekazuje `allowedResourceIds` (osoba bez grupy nie dostaje obiektu „tylko dla grup”). FIFO korzysta z tych samych kandydatów. Dodatkowo każda odpowiedź przechodzi niezależny walidator `alignToSlots` (cały wolny slot, jeden przydział na slot EXCLUSIVE, suma osób ≤ pojemność CAPACITY); pole `alignment` raportuje odrzucenia — po integracji 0. Test integracyjny Agenta 3 rezerwuje **każdą** rekomendację (i baseline FIFO) przez hold + płatność.

Benchmark `GET /optimizer/benchmark` (domyślnie cały zbiór 90+14 dni) uruchamia `runBenchmark` z pakietu: optymalizator per dzień vs FIFO globalnie, te same żądania (`OPEN` + `UNFULFILLED`), sloty i ograniczenia. **Metryki końcowe to `validated`** — liczą wyłącznie przydziały zweryfikowane przez backend jako rezerwowalne. Liczony na żywo przy każdym wywołaniu — nie wpisujcie wyników na sztywno. Dla historii to symulacja kontrfaktyczna („jak można było przydzielić zgłoszony popyt do faktycznie wolnych slotów”), nie prognoza.

Wynik na zbiorze seeda (kotwica 2026-12-11, policzony 10.12, dane SYNTETYCZNE): 148 żądań, 1418 slotów — optymalizator **45**, FIFO **43** (+2 grupy, +3000 osobo-minut), 0 odrzuceń przy weryfikacji, 66/66 partycji dziennych z udowodnionym optimum (względem zbioru kandydatów). Dla otwartego popytu na 14 dni (`/recommend`, 63 żądania) oba podejścia dają 22. Różnica jest umiarkowana i zależy od konkurencji o te same sloty — to nie jest prognoza dla MOSiR.

## Ograniczenia i kompromisy (uczciwie)

- Okno wyścigu przy otwieraniu: anulowanie po odebraniu komendy przez urządzenie (≤ TTL 15 s) oznacza ją jako `FAILED`, ale nie cofnie impulsu już wykonanego. Brak atomowego fizycznego odwołania.
- Urządzenie offline nie otrzyma komendy; TTL wygasa — brak fałszywego sukcesu, UI pokazuje plan B. Ewakuacja zawsze niezależna od aplikacji. ESP32 to prototyp, nie certyfikowany system kontroli dostępu.
- Limiter prób (429) jest w pamięci procesu — wystarczający dla demo na jednym węźle, nie dla klastra.
- Płatności to mock (`provider=MOCK`), zwroty rejestrowane jako status `REFUNDED`. Brak integracji ESOK/PSP.
- Personel basenu modelowany jako okna MOSiR (ratownik na dyżurze w całym oknie).
- Licznik wejść to szacunek/alert dla operatora — nie blokuje wejścia, nie identyfikuje osób.
- `DEMO_MODE=true` pozwala zalogować się jako dowolne konto z bazy (wszystkie są syntetyczne). Nigdy nie włączać przy prawdziwych danych.
- Hold nie jest idempotentny po kluczu (podwójne kliknięcie na EXCLUSIVE kończy się 409 dla drugiego żądania, na basenie mogą powstać dwie blokady tego samego użytkownika — limit 3 aktywnych).
- Testowane: logika symulatora Agenta 3 przeciw prawdziwym handlerom (in-process) oraz osobne procesy serwer + symulator po HTTP na localhost. **Nie testowano fizycznego ESP32 ani HTTPS z certyfikatem w sieci demo.**
- Windows: przy działającym `next dev` `prisma generate` (postinstall) może zgłosić `EPERM` (zablokowany plik silnika) — zatrzymaj serwer i powtórz `npm install`.
