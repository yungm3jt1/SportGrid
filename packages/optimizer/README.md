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

Mapowanie: `OptimizerResource.priceGrossGrosze` = `Resource.priceGrossGrosze` (EXCLUSIVE — za cały zasób na blok `durationMinutes`; CAPACITY — za osobę). `sports` opcjonalne — domyślnie z `facilityKind` (`defaultSportsForKind`). Limity wejścia: `LIMITS` (500 żądań / 200 zasobów / 20 000 slotów) — przekroczenie rzuca `RangeError` → 422.

Wyjście jest zgodne z kontraktem v1; pola dodatkowe są opcjonalne i addytywne: `Assignment.facilityId`, `Assignment.priceGrosze`, `Unassigned.message` (polskie wyjaśnienie), `Metrics.{baselineAssignedPersonMinutes, objective, searchMode, provenOptimal, nodesExplored, totalScore}`. Jedynym niedeterministycznym polem jest `metrics.runtimeMs`.

Agent 1: `reason` w `Assignment` to gotowe polskie wyjaśnienie; `Unassigned.reason` ∈ `NO_COMPATIBLE_RESOURCE | OUTSIDE_WINDOW | CAPACITY | BUDGET | CONFLICT | NO_FEASIBLE_ASSIGNMENT`, a `message` mówi dlaczego (np. „brak ratownika”). Porównanie z FIFO: `metrics.baselineAssignedRequests` lub `recommendFifo(input)`.

## Algorytm

1. **Kandydaci** (per żądanie, niezależnie od innych): zgodny sport → rozmiar grupy ≤ pojemność (bez dzielenia) → budżet → wolne okna w `[from,to)` → okno czasowe ± `flexibilityMinutes` (`latestEnd` to **koniec** gry) → pozostała pojemność slotów → pokrycie przez okno personelu. Starty na siatce 15 min + krawędzie okien. Pierwszy filtr, który wyeliminował wszystko, staje się powodem `Unassigned`.
2. **Score** (całkowity, deterministyczny): 1000 + 200 za preferowany obiekt − 2/min poza oknem − 1/15 min opóźnienia w oknie − 1/zł na osobę − 10/km (macierz fikcyjna) − 15 za każdą lukę krótszą niż blok (fragmentacja). Koszt liczony **na osobę**, aby nie dyskryminować większych grup. Brak cech osobowych, brak cen zależnych od tożsamości.
3. **Wybór**: leksykograficznie (cel główny, suma score). Cel główny: liczba grup (domyślnie) lub `options.objective: 'PERSON_MINUTES'`.
   - heurystyka startowa: zachłannie (najmniej opcji najpierw) + lokalna naprawa (przeniesienie jednego blokującego żądania),
   - **branch-and-bound** z ograniczeniami górnymi; limit węzłów (200 000) i czasu (500 ms). Gdy limit zadziała, zwraca najlepszy znaleziony wynik z `provenOptimal: false`. Powyżej 60 żądań — tylko heurystyka (`searchMode: 'HEURISTIC'`).
   - tie-break: wcześniejszy `createdAt`, potem ID.
4. **Ograniczenia łączne**: EXCLUSIVE — brak nakładania z buforem; CAPACITY — suma osób ≤ pozostała pojemność w każdej chwili.
5. **FIFO baseline**: kolejność `createdAt`, najwcześniejszy dopuszczalny termin, bez lookahead, te same kandydaty i ograniczenia.

„Optimum” dotyczy zbioru kandydatów (siatka 15 min, top 40 na żądanie) — nie twierdzimy, że heurystyka gwarantuje optimum.

## Benchmark vs FIFO

```bash
npm run benchmark                                  # zapasowy generator syntetyczny (seed 20261210, 14 dni)
node scripts/benchmark.ts --input seed-export.json # DOCELOWO: eksport OptimizerInput z seeda PostgreSQL (Agent 2)
node scripts/benchmark.ts --synthetic --json --out report.json
```

Benchmark dzieli żądania na dni (Europe/Warsaw), każdy dzień optymalizuje dokładnie i przekazuje kolejnym dniom pomniejszone sloty; FIFO działa globalnie. Raport zawiera etykietę „DANE SYNTETYCZNE”, założenia i powody nieobsłużenia dla obu metod. Liczby są liczone przy każdym uruchomieniu — nie wpisujcie ich na sztywno w UI/slajdy, tylko z `--out`.

**Do zrobienia przez Agenta 2:** skrypt eksportujący z seeda (`unfulfilled` DemandRequest + dostępność na 14 dni) do JSON w kształcie `OptimizerInput`, żeby benchmark liczył się na wspólnym zbiorze danych.

## Demo i testy

```bash
npm run demo                 # 4 fixture: flexible-vs-fixed, time-shift, pool-capacity, scenario-c
npm test                     # node:test (Node ≥ 22.18, natywne TS); pliki *.unit.ts — nie kolidują z vitest
npm run typecheck
npm run build                # dist/ dla importu z Next.js
```

Testy: brak rozwiązania, konflikt, pojemność współdzielona i resztkowa, zbyt duża grupa, brak ratownika, bufor, elastyczność, `latestEnd`≠ostatni start, sport/budżet, tie-break, determinizm i niemutowalność wejścia, limity węzłów/czasu/trybu, cel PERSON_MINUTES, raporty, benchmark; **60 losowych instancji porównanych z wyczerpującą wyrocznią** i niezależny walidator wszystkich ograniczeń.

## Założenia i ograniczenia

- Żądanie nie przechodzi przez północ; benchmark partycjonuje po dniu lokalnym.
- Personel modelowany jako okno dostępności per obiekt (bez limitu liczby torów na ratownika).
- Bufor stosowany tylko między przydziałami EXCLUSIVE w ramach jednego przebiegu; bufor wobec istniejących rezerwacji odejmuje backend w slotach.
- Fixture używają `pool-01-open` (jedna sesja 30 miejsc) dla czytelności; seed/mocks mają tory `pool-01-lane-N`.
- `maxPriceGrosze` = łączny limit dla grupy.
