# Licznik wejść/wyjść — Python + OpenCV (P2, opcjonalny)

Anonimowe liczenie przejść przez kontrolowane wejście. Wynik to **szacunek i alert dla operatora** — nigdy podstawa odmowy dostępu, nigdy sterowanie zamkiem.

**Prywatność:** brak rozpoznawania twarzy i identyfikacji; ID ścieżek są lokalne i krótkotrwałe (znikają z kadru = zapomniane); **klatki nie są zapisywane**; do backendu trafia wyłącznie `{eventId, observedAt, direction, confidence}`. Kamera tylko na wejście, za zgodą — nie szatnie, nie przestrzenie uczniów.

## Uruchomienie

```bash
cd edge/vision
python -m unittest discover -s tests -t .                           # 17 testów, bez OpenCV i bez kamery
python -m sportgrid_counter replay                                    # wszystkie scenariusze syntetyczne (bez kamery)

python -m venv .venv && .venv/Scripts/pip install -r requirements.txt  # OpenCV tylko do kamery/nagrania/podglądu
.venv/Scripts/python -m sportgrid_counter replay --scenario queue_sideways_exit --show
.venv/Scripts/python -m sportgrid_counter live --camera 0 --show --blur --gate gate.json
.venv/Scripts/python -m sportgrid_counter video --file nagranie_testowe.mp4 --show
```

Wysyłka do backendu (`--send`): `COUNTER_API_BASE_URL` (HTTPS poza localhost), `COUNTER_DEVICE_ID` (domyślnie `dev-pool-01-counter` — urządzenie z capability `COUNT`), `COUNTER_DEVICE_TOKEN` (z `.secrets/device-tokens.json`, tylko env). Bez sieci zdarzenia czekają w `.spool/events.jsonl` i są dosyłane w kolejności; backend deduplikuje po `eventId`.

## Jak liczy

```
   ROI ┌────────────────────────────┐
       │  B (wewn.) ═══════════      │   INSIDE
       │            ║ korytarz P ║   │   SIDE (między liniami, poza korytarzem = odejście w bok)
       │  A (zewn.) ═══════════      │   OUTSIDE
       └────────────────────────────┘
```

1. Detekcja osób: OpenCV HOG (wbudowany, bez pobierania modelu) → filtr pewności i **ROI** → **NMS** (podwójne detekcje tej samej osoby → jedna).
2. Tracker IoU z punktem u stóp (środek dolnej krawędzi bbox — stabilny przy perspektywie); nowa ścieżka potwierdzona po 2 klatkach.
3. Automat stanów per ścieżka: `OUTSIDE → IN_CORRIDOR_FROM_A → INSIDE` = **IN**; odwrotnie = **OUT**. Histereza 0,02 przy liniach.

| Sytuacja | Wynik |
|---|---|
| pełne przejście A→P→B (≤ 10 s) | IN, pewność = średnia detekcji − 0,1 × klatki bez detekcji |
| wahanie / stanie na linii | brak zmiany stanu, licznik nie rośnie z każdą klatką |
| zawrócenie z korytarza | brak zliczenia (`reversals`) |
| odejście bokiem z kolejki | brak zliczenia (`sidewaysExits`) |
| utrata ścieżki w korytarzu / okluzja > 5 klatek / przejście > 10 s | **niepewne**, brak zliczenia (`uncertain`) — nie zgadujemy |
| pojawienie się w środku korytarza | brak zliczenia (stan nieznany) |
| dwie osoby razem | dwa osobne zdarzenia |
| pewność < 0,5 | zdarzenie wysłane; backend loguje `COUNT_LOW_CONFIDENCE` (ostrzeżenie dla operatora) |

`estimatedOccupancy = max(0, IN − OUT)` — zależy od momentu startu licznika i utraconych ścieżek; porównanie z `partySize` to alert, nie dowód.

## Testy

- `tests/test_counter.py` (17): każdy scenariusz z `synthetic.py` (wejście, wyjście, wahanie na linii, zawrócenie, odejście bokiem, dwie osoby, wyjście i ponowne wejście, utrata w korytarzu, krótka/długa okluzja, start w korytarzu, poza ROI, niska pewność), podwójne detekcje, brak wzrostu per klatka, timeout, kształt zdarzenia (tylko 4 pola), kolejka offline, token tylko w nagłówku, HTTPS.
- Integracja z prawdziwym backendem: `npm run test:integration -w @sportgrid/device-sim` uruchamia ten moduł (`replay --send`) przeciw handlerowi `count-events` na PostgreSQL (zdarzenia przyjęte, ostrzeżenie niskiej pewności, zły token → odrzucone).

## Walidacja na prawdziwym nagraniu (za zgodą)

```bash
.venv/Scripts/python -m sportgrid_counter.evaluate --video klip01.mp4 --truth klip01.truth.json --gate gate.json --out raport.json
.venv/Scripts/python -m sportgrid_counter.evaluate --perf-only --width 1280 --height 720    # tylko FPS/CPU
```

Adnotację (`truth.example.json`) wypełnia człowiek oglądający klip: przejścia (`t`, `IN`/`OUT`, tagi `close_pair`, `occlusion`) i nie-przejścia (`SIDEWAYS_EXIT`, `REVERSAL`, `LOITER`). Raport: poprawne/fałszywe/pominięte per kierunek (tolerancja ±1,5 s), skuteczność dla par i okluzji, czy odejścia w bok i zawrócenia NIE zostały policzone, liczba niepewnych ścieżek, FPS i CPU. Nagranie jest czytane klatka po klatce — nic nie jest kopiowane ani zapisywane.

**Stan (10.12.2026):** brak nagrania → dokładność w rzeczywistych warunkach **niezmierzona**. Zmierzona tylko przepustowość na tym PC (klatki syntetyczne): 640×480 → 35,8 FPS, 1280×720 → 66,6 FPS, ~40–46% CPU maszyny (16 wątków). Szczegóły: `edge/VALIDATION_RESULTS.md`.

## Ograniczenia (uczciwie)

- HOG **nie był zweryfikowany na rzeczywistym nagraniu** (brak materiału testowego) — działa poprawnie na pustej klatce i w potoku; dokładność zależy od kąta kamery, światła i okluzji. Kamera z góry pogarsza HOG — wtedy podmień detektor (interfejs `detect(frame) -> list[Detection]`).
- Geometria bramki (`gate.json`) wymaga kalibracji na stanowisku.
- Pewność to przybliżenie z wyniku SVM, nie prawdopodobieństwo.
