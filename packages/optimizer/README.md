# @sportgrid/optimizer — alokacja grup do obiektów i slotów

Czysta, deterministyczna funkcja: **przydziela grupy/mieszkańców do wolnych zasobów szkół**, maksymalizując liczbę obsłużonych żądań bez naruszania czasu szkoły, pojemności, bufora, personelu i budżetu. Bez zależności runtime, bez bazy, bez zapisu, bez LLM. Zwraca **rekomendacje** — zatwierdzenie zawsze przez `POST /bookings/hold` (ponowna kontrola dostępności).

> Wszystkie fixture i benchmarki działają na **danych syntetycznych**. To nie są statystyki MOSiR.

## Użycie (Agent 2 — adapter `/optimizer/recommend`)

```ts
import { recommend } from '@sportgrid/optimizer';

const result = recommend({
  requests,                 // DemandRequest[] z body (walidacja Zod po stronie API)
  resources,                // OptimizerResource[] z Resource + Facility (kind, rules.bufferMinutes, rules.requiresStaff)
  slots,                    // Slot[] z serwisu dostępności (już bez SCHOOL/MAINTENANCE/HOLD/CONFIRMED)
  staffWindows,             // okna ratownika/personelu; brak = zasób requiresStaff NIEDOSTĘPNY (bezpieczny default)
  from, to,
});
// → { assignments: Assignment[], unassigned: Unassigned[], metrics: Metrics }  (kontrakt v1 §5)
```

Mapowanie: `OptimizerResource.priceGrossGrosze` = `Resource.priceGrossGrosze` (EXCLUSIVE — za cały zasób na blok `durationMinutes`; CAPACITY — za osobę). **Algorytm nie zawiera logiki zależnej od typu obiektu:** `facilityKind` jest informacyjne (dowolny napis); zgodność wynika wyłącznie z `sports` zasobu (bez rozróżniania wielkości liter; brak listy = zasób niezgodny z niczym), limit grupy = `min(capacity, maxPartySize)`, nadzór = `requiresStaff` + `staffWindows` (okno per obiekt lub per zasób przez `resourceId`, np. jeden tor). `defaultSportsForKind` to tylko pomocnik dla danych demo. Limity wejścia: `LIMITS` (500 żądań / 200 zasobów / 20 000 slotów) — przekroczenie rzuca `RangeError` → 422.

Wyjście jest zgodne z kontraktem v1; pola dodatkowe są opcjonalne i addytywne: `Assignment.facilityId`, `Assignment.priceGrosze`, `Unassigned.message` (polskie wyjaśnienie), `Metrics.{baselineAssignedPersonMinutes, objective, searchMode, provenOptimal, nodesExplored, totalScore}`. Jedynym niedeterministycznym polem jest `metrics.runtimeMs`.

Agent 1: `reason` w `Assignment` to gotowe polskie wyjaśnienie; `Unassigned.reason` ∈ `NO_COMPATIBLE_RESOURCE | OUTSIDE_WINDOW | CAPACITY | BUDGET | CONFLICT | NO_FEASIBLE_ASSIGNMENT`, a `message` mówi dlaczego (np. „brak ratownika”). Porównanie z FIFO: `metrics.baselineAssignedRequests` lub `recommendFifo(input)`.

## Tryb kandydatów: EXACT_SLOTS (domyślny)

Kandydat = **cały slot z backendu** (`/availability`, siatka `duration + bufor` z okien MOSiR) — dokładnie to, co przyjmie `POST /bookings/hold` (`isGridSlot` + `evaluateSlot`). Algorytm nigdy nie proponuje fragmentu slotu, więc adapter backendu nie musi niczego odrzucać (`alignment.dropped* = 0`, sprawdzone testem integracyjnym).

- Slot **krótszy** niż żądany czas → niezgodny (`NO_COMPATIBLE_RESOURCE`, komunikat podaje obie długości). Slot **dłuższy** → dopuszczalny, kara w score (5 pkt / 15 min nadmiaru), osobo-minuty z żądanego czasu (`Assignment.servedMinutes`), nie z długości slotu.
- Okno żądania dotyczy czasu gry `[start, start + durationMinutes)`; cena = pełna cena slotu (formuła `priceFor` backendu).
- `allowedResourceIds` (np. obiekt `GROUPS_ONLY` dla osoby bez grupy) — filtr twardy.
- Zgodność wielu przydziałów po rezerwacji: EXCLUSIVE — brak nakładania w `[start − bufor, end + bufor)` (także sloty z różnych okien bliżej niż bufor); CAPACITY — suma osób ≤ `remainingCapacity` slotu.
- `slotMode: 'WINDOWS'` — dawny tryb siatki 15 min w scalonych oknach, wyłącznie do analizy „co gdyby siatka była elastyczna” (takich przydziałów backend nie przyjmie).

## Algorytm

1. **Kandydaci** (per żądanie, niezależnie od innych): dozwolone zasoby → zgodny sport → rozmiar grupy ≤ pojemność (bez dzielenia) → długość slotu ≥ żądany czas → budżet → wolne sloty w `[from,to)` → okno czasowe ± `flexibilityMinutes` (`latestEnd` to **koniec** gry) → pozostała pojemność → pokrycie przez okno personelu. Pierwszy filtr, który wyeliminował wszystko, staje się powodem `Unassigned`. Pełny zbiór kandydatów (limit 500, odcięcia raportuje `metrics.truncatedRequests`).
2. **Score** (całkowity, deterministyczny): 1000 + 200 za preferowany obiekt − 2/min poza oknem − 1/15 min opóźnienia w oknie − 1/zł na osobę − 10/km (macierz fikcyjna) − 15 za każdą lukę krótszą niż blok (fragmentacja). Koszt liczony **na osobę**, aby nie dyskryminować większych grup. Brak cech osobowych, brak cen zależnych od tożsamości.
3. **Wybór**: leksykograficznie (cel główny, suma score). Cel główny: liczba grup (domyślnie) lub `options.objective: 'PERSON_MINUTES'`.
   - heurystyka startowa: zachłannie (najmniej opcji najpierw) + lokalna naprawa (przeniesienie jednego blokującego żądania),
   - **branch-and-bound** z ograniczeniami górnymi; limit węzłów (200 000) i czasu (500 ms). Gdy limit zadziała, zwraca najlepszy znaleziony wynik z `provenOptimal: false`. Powyżej 60 żądań — tylko heurystyka (`searchMode: 'HEURISTIC'`).
   - tie-break: wcześniejszy `createdAt`, potem ID.
4. **Ograniczenia łączne**: EXCLUSIVE — brak nakładania z buforem; CAPACITY — suma osób ≤ pozostała pojemność w każdej chwili.
5. **FIFO baseline**: kolejność `createdAt`, najwcześniejszy dopuszczalny termin, bez lookahead, te same kandydaty i ograniczenia.

„Optimum” dotyczy zbioru kandydatów — nie twierdzimy, że heurystyka gwarantuje optimum.

## Benchmark vs FIFO

```bash
npm run benchmark:seed      # eksport seeda Agenta 2: lib/contracts/fixtures/optimizer-input.json (+ porównanie z trybem WINDOWS)
npm run benchmark           # zapasowy generator syntetyczny
node scripts/benchmark.ts --input <plik> [--mode EXACT_SLOTS|WINDOWS] [--compare-windows] [--json] [--out raport.json]
```

Optymalizator działa per dzień (Europe/Warsaw) z dokładnym przeszukiwaniem i przekazuje kolejnym dniom pomniejszone sloty (całe sloty, jak po hold); FIFO — globalnie w kolejności zgłoszeń. Raport zawiera `conditions`: tryb, liczbę żądań z ≥1 kandydatem, liczbę par żądanie×slot, **`candidateSetsIdentical`** (zbiory kandydatów obu metod identyczne mimo partycjonowania) i `truncatedRequests`; obsłużone żądania i uczestników, osobo-minuty, wykorzystanie (EXCLUSIVE i CAPACITY osobno), czasy obu metod, optymalność per partycja, powody nieobsłużenia, liczbę przydziałów nierezerwowalnych. Wszystko liczone przy uruchomieniu — nie wpisujcie liczb na sztywno, tylko z `--out`.

Raport podaje SHA-256 pliku wejściowego (dowód identycznego, zamrożonego zbioru po obu stronach) oraz **dwie definicje osobo-minut**: `assignedPersonMinutes` (żądany czas gry) i `bookedSlotPersonMinutes` (długość zarezerwowanego slotu — definicja `validated` backendu). Rozbieżność „+2460” vs „+3000” w README backendu to wyłącznie różnica tych definicji (7 żądań 60 min w slotach 90 min); liczba obsłużonych żądań jest zgodna. Szczegóły i wyniki: `edge/VALIDATION_RESULTS.md`.

## Scenariusz ilustracyjny (oddzielny od benchmarku)

```bash
npm run illustrative          # krok po kroku: decyzje FIFO, co je blokuje, układ alokacji; --json dla UI/prezentacji
```

`fixtures/illustrative.ts` — **skonstruowany celowo** jeden wieczór z konfiguracją zasobów jak w seedzie, pokazujący trzy mechanizmy: wybór zasobu (jedyny slot 90 min dla ligi), przesunięcie w czasie elastycznych grup, współdzieloną pojemność basenu; plus grupę, której nie obsłuży nikt. Wynik obu metod jest liczony, opis mechanizmów sprawdzany testem względem faktycznych przydziałów. Oznaczony jako ilustracja, nie jest częścią zbioru benchmarku (test) i nie jest pomiarem.

## Test rezerwowalności z prawdziwym backendem

```bash
docker compose exec db createdb -U sportgrid sportgrid_test_optimizer   # jednorazowo; własna baza, nie koliduje z `npm test`
npm run test:integration -w @sportgrid/optimizer
```

Seed testowy → `POST /optimizer/recommend` (otwarty popyt) → **każda** rekomendacja po kolei przez `POST /bookings/hold` + mock pay (cena rezerwacji = cena rekomendacji); to samo dla baseline FIFO; ponowne wywołanie po rezerwacjach nie proponuje zajętych slotów. Plus `alignment.dropped* = 0`.

## Demo i testy

```bash
npm run demo                 # 4 fixture: flexible-vs-fixed, time-shift, pool-capacity, scenario-c
npm test                     # node:test (Node ≥ 22.18, natywne TS); pliki *.unit.ts — nie kolidują z vitest
npm run typecheck
npm run build                # dist/ dla importu z Next.js
```

Testy (`node --test`, 57): ogólność (EXCLUSIVE, CAPACITY, niezależne tory, wiele zasobów w obiekcie, sloty 45/60/90 min, nadzór per zasób/obiekt, nowe typy obiektów, `maxPartySize`), scenariusz ilustracyjny, własności zamrożonego zbioru seeda, EXACT_SLOTS (domyślność, krótszy/dłuższy slot, okno czasu gry, cena slotu, `allowedResourceIds`, bufor między oknami, pojemność slotu, **sekwencyjny „hold” wszystkich rekomendacji wg reguł backendu na 40 losowych instancjach + wyrocznia**), brak rozwiązania, konflikt, pojemność współdzielona i resztkowa, zbyt duża grupa, brak ratownika, bufor, elastyczność, `latestEnd`≠ostatni start, sport/budżet, tie-break, determinizm i niemutowalność wejścia, limity węzłów/czasu/trybu, cel PERSON_MINUTES, raporty, benchmark; **60 losowych instancji porównanych z wyczerpującą wyrocznią** i niezależny walidator wszystkich ograniczeń.

## Założenia i ograniczenia

- Żądanie nie przechodzi przez północ; benchmark partycjonuje po dniu lokalnym.
- Nadzór modelowany jako okna dostępności (per obiekt lub per zasób), bez limitu liczby torów na jednego ratownika.
- Bufor stosowany tylko między przydziałami EXCLUSIVE w ramach jednego przebiegu; bufor wobec istniejących rezerwacji odejmuje backend w slotach.
- Fixture używają `pool-01-open` (jedna sesja 30 miejsc) dla czytelności; seed/mocks mają tory `pool-01-lane-N`.
- `maxPriceGrosze` = łączny limit dla grupy.
