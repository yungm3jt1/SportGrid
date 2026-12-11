# Agent 3 — wyniki walidacji (faza 3, 10.12.2026)

Wyniki rozdzielone na: **A. oprogramowanie** (wykonane), **B. sprzęt** (niewykonane), **C. wizja na prawdziwym nagraniu** (niewykonane). Wszystkie dane SYNTETYCZNE — nie są to statystyki MOSiR. Liczby poniżej pochodzą z faktycznych uruchomień; odtworzenie — polecenia przy każdej sekcji.

## A. Oprogramowanie — WYKONANE

### A1. Optymalizator na zamrożonym zbiorze seeda

> **Uwaga (11.12.2026): liczby w tej sekcji są historyczne** (zbiór przed korektą danych z 10.12 — 148 żądań). Aktualny, zamrożony wynik (v0.3) jest w `lib/contracts/fixtures/benchmark-snapshot.json` i w README: 151 żądań, optymalizator **62** vs FIFO **60**, uczestnicy **575 vs 534**, osobominuty gry **33 480 vs 31 020**. Test `tests/benchmark-consistency.test.ts` pilnuje zgodności API = plik = skrypt.

Wejście: `lib/contracts/fixtures/optimizer-input.json` (eksport Agenta 2, seed 20261211, kotwica 2026-12-11), **SHA-256 `6dc426f610b06db0b9af51aea7653ec839322e46d39f6c1ab23566d483b602d9`**. Polecenie: `npm run benchmark:seed -w @sportgrid/optimizer`.

| | Alokacja | FIFO |
|---|---|---|
| Obsłużone żądania | 45 / 148 | 43 / 148 |
| Obsłużeni uczestnicy | 473 | 432 |
| Osobo-minuty (żądany czas gry) | 29 100 | 26 640 |
| Osobo-minuty (długość zarezerwowanego slotu) | 30 420 | 27 420 |
| Przydziały nierezerwowalne | 0 | 0 |

Warunki identyczne: tryb `EXACT_SLOTS`, 60 żądań z ≥1 kandydatem, 108 par żądanie×slot, `candidateSetsIdentical = true`, 0 odcięć; optimum udowodnione w 66/66 partycjach dziennych (względem zbioru kandydatów). Czas: ~150–200 ms alokacja, ~5–8 ms FIFO (zależnie od obciążenia maszyny).

**Rozbieżność z README backendu wyjaśniona:** README podaje „+3000 osobo-minut”, pakiet „+2460”. Liczba żądań (45 vs 43) jest zgodna. Różnica wynika wyłącznie z definicji osobo-minut: backend (`server/services/optimizer.ts`, `personMinutes`) liczy długość slotu (`endAt − startAt`), pakiet — żądany czas gry (`servedMinutes`). Dotyczy dokładnie 7 przydziałów: żądania 60 min w slotach 90 min `hall-01-main`. Raport pakietu podaje teraz obie wartości (`assignedPersonMinutes`, `bookedSlotPersonMinutes`) i hash wejścia.

**Do Agenta 2 (pliki backendu — nie zmieniane przez Agenta 3):**
1. `personMinutes` → `a.partySize * (a.servedMinutes ?? długość slotu)` albo opisać w UI/README, że to osobo-minuty slotu.
2. Seed: 30/30 żądań pływania ma 60 min, a sesje `pool-01-session` 45 min → żadne nie jest rezerwowalne (wykorzystanie basenu 0%). Ujednolicić długości w generatorze lub sesji.
3. Opcjonalnie: przekazywać `maxPartySize = facility.rules.maxPeople` (hold sprawdza ten limit; w seedzie dziś równy `capacity`).
4. `GET /optimizer/benchmark` liczy na żywej bazie — po rezerwacjach na demo różni się od zamrożonego pliku; do porównań używać pliku z hashem powyżej.

### A2. Optymalizator — testy (`npm test -w @sportgrid/optimizer`: 57/57)

Ogólność bez logiki zależnej od typu obiektu (`test/generality.unit.ts`, każdy przypadek z wyczerpującą wyrocznią): zasób EXCLUSIVE; CAPACITY; niezależnie rezerwowalne tory pływackie (bez dzielenia grup między tory); wiele zasobów w obiekcie; sloty 45/60/90 min w jednym wejściu; nadzór per zasób i per obiekt; nowe typy (`CLIMBING_WALL`, `TENNIS_COURT`) bez zmian kodu; `maxPartySize`; zasób bez `sports` niezgodny z niczym. Zamrożony zbiór (`test/frozen-dataset.unit.ts`) — własności, nie liczby.

Rezerwowalność z prawdziwym backendem (`npm run test:integration -w @sportgrid/optimizer`, PostgreSQL): 3/3 — każda rekomendacja i baseline FIFO przechodzą hold + mock pay.

### A3. Scenariusz ilustracyjny (oddzielny od benchmarku)

`npm run illustrative -w @sportgrid/optimizer` — **skonstruowany celowo**, by pokazać mechanizm (wybór zasobu, przesunięcie w czasie, współdzielona pojemność); konfiguracja zasobów jak w seedzie, jeden wieczór, dane fikcyjne. Wynik liczony: FIFO 4/9, alokacja 8/9 (optimum udowodnione). Nie jest pomiarem ani prognozą; nie trafia do zbioru benchmarku (sprawdzone testem).

### A4. SmartGate — symulator × backend

`npm run test:integration -w @sportgrid/device-sim` (PostgreSQL, prawdziwe handlery tras): 10/10 — aktywna rezerwacja (jeden impuls → ACK), duplikat, wygaśnięcie przed pobraniem, zgubiony ACK + restart, utrata sieci, nieuprawniony użytkownik, urządzenie offline → 503, anulowanie przed wykonaniem, licznik Python → `count-events`, oraz próba na sucho `scripts/hw-validate.ts` z symulatorem w roli płytki (kroki automatyczne PASS, kroki wzrokowe NOT_CONFIRMED). Jednostkowe: 21/21.

### A5. Firmware ESP32 — kompilacja

`arduino-cli compile --fqbn esp32:esp32:esp32` (core 3.3.12): `smartgate` 78% flash / 14% RAM, `gate_logic_test` 20% / 6% — **tylko kompilacja**, nie uruchomienie.

### A6. Licznik OpenCV — testy i przepustowość

Testy: 20/20 (`python -m unittest discover -s tests -t .` w `edge/vision`) — trajektorie syntetyczne i logika oceny.

Przepustowość (`python -m sportgrid_counter.evaluate --perf-only`), ten komputer: AMD (Family 25 Model 68), 16 wątków, OpenCV 4.14.0, HOG, klatki syntetyczne (szum):

| Wejście | Detektor widzi | FPS | CPU procesu (% jednego rdzenia) | CPU (% maszyny) |
|---|---|---|---|---|
| 640×480 | 480×360 | 35,8 | 625 | 39,1 |
| 1280×720 | 480×270 | 66,6 | 729 | 45,5 |

To pomiar przepustowości, **nie dokładności**. Na laptopie/PC innej klasy wynik będzie inny.

## B. Sprzęt — NIE WYKONANO

Brak potwierdzonej specyfikacji (płytka, element wykonawczy, driver, zasilanie, czujnik) i brak podłączonej płytki (`arduino-cli board list` → „No boards found”). Procedura, lista potwierdzeń i pusta tabela wyników: `edge/esp32/HARDWARE_VALIDATION.md`. Na demo: symulator jako plan B.

## C. Wizja na prawdziwym nagraniu — NIE WYKONANO

Brak nagrania testowego za zgodą. Narzędzie gotowe: `python -m sportgrid_counter.evaluate --video klip.mp4 --truth klip.truth.json` (wzór adnotacji `edge/vision/truth.example.json`) — mierzy poprawne IN/OUT, odejścia w bok, zawrócenia, pary, okluzje, fałszywe zliczenia, niepewne ścieżki, FPS i CPU. **Nie deklarujemy dokładności w rzeczywistych warunkach na podstawie trajektorii syntetycznych.**
