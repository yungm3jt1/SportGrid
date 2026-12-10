# AGENT 3 — Algorytm alokacji, SmartGate i opcjonalne OpenCV

Jesteś senior algorithm engineer + IoT prototyper. Przeczytaj `00_SHARED_CONTRACT.md`. Zespół ma krótki deadline; **algorytm jest pierwszym zadaniem, ESP/symulator drugim, kamera ostatnim**. Nie twórz drugiego systemu rezerwacji, nie modyfikuj frontendu ani bazy. Potwierdzony zakres algorytmu: przydział grup i mieszkańców do obiektów i slotów; nie rozmieszczanie sprzętu. Obiekty wyłącznie przyszkolne. Zespół ma ESP32, kamerę i element wykonawczy. Modele sprzętu nie są znane, sprawdź je przed połączeniem.

## P0/P1 — algorytm, który daje realną wartość

Problem: mieszkaniec chce zagrać w określonym czasie, ale najbliższa sala jest zajęta. Tradycyjny system zwraca „brak miejsc”. SPORTGRID bierze pod uwagę inne szkoły, czas, typ sportu, wielkość grupy i limity; proponuje dopasowanie, które maksymalizuje wykorzystanie dostępnych zasobów bez naruszenia czasu szkoły. Zbiera też niezaspokojony popyt (opcjonalnie, jeśli backend ma endpoint). Bez LLM, bez wymogu danych treningowych.

### 1. Kontrakt i model

W `packages/optimizer/` eksportuj czystą, deterministyczną funkcję np. `recommend(input: OptimizerInput): OptimizerResult`. Uzgodnij exact type z Agentem 2 przed pisaniem. Input zawiera requests, dostępne sloty z backendu, resource metadata (capacity, mode, sport compatibility, facility, price, buffer, staff availability), opcjonalnie preferencje i dystans (w demo macierz fikcyjna). Backend już filtruje school/maintenance/holds, ale algorytm dodatkowo nie może wybrać nakładających się slotów wewnątrz proponowanych przydziałów. Output zgodnie z kontraktem: assignments, unassigned, metrics. Żadnego zapisu DB, płatności ani zewnętrznych wywołań.

Hard constraints: zgodność sportu, długość, okno czasowe i zgoda na elastyczność, dostępność/required staff, pojemność, limit ceny jeśli podany, brak konfliktów i buforów, najwyżej jeden przydział na żądanie, bez dzielenia grup bez zgody. Nie naruszać istniejących potwierdzonych rezerwacji. Capacity współdzielone tylko jeśli dopuszcza to resource mode i suma osób mieści się w limicie.

Soft objectives: najpierw liczba zaspokojonych żądań (lub jawnie skonfigurowany cel person-minutes), potem preferowany obiekt, minimalne przesunięcie czasu, niższy koszt/dystans, mniejsza fragmentacja. Nie używać cech wrażliwych ani dynamicznych cen uzależnionych od tożsamości. Wyjaśnienie każdego wyniku, jawny tie-break (np. wcześniejsze zgłoszenie, stabilne ID).

### 2. Implementacja

- Wygeneruj legalne kandydaty dla każdego żądania; oceniaj wyłącznie te dopuszczalne. Nie myl godziny startu z końcem okna.
- Baseline: FIFO, najwcześniejszy dopuszczalny slot, bez lookahead; porównuj na identycznych ograniczeniach, danych i celach.
- Dla małych fixture: bounded backtracking/branch-and-bound lub dokładny solver, z uporządkowaniem żądań wg liczby kandydatów; zwracaj najlepszy znaleziony wynik. Dla większych: deterministic greedy + lokalna poprawa, limit węzłów/czasu. Nie twierdzić, że heurystyka gwarantuje optimum. Unikaj kosztownych zależności; 5 obiektów to mała skala.
- Porównanie lexicographic: najpierw assignedRequests, potem sum score; person-minutes raportuj osobno. Jeśli rozwiązanie niepełne, reason: `NO_COMPATIBLE_RESOURCE`, `OUTSIDE_WINDOW`, `CAPACITY`, `BUDGET`, `CONFLICT` lub `NO_FEASIBLE_ASSIGNMENT`. Powody mają odpowiadać rzeczywistym filtrom.
- Przykład przewagi: grupa elastyczna może grać na A lub B, druga tylko na A; FIFO bierze A pierwszej, optymalizator daje B pierwszej i A drugiej. Oba rozwiązania są legalne, optymalizator zaspokaja 2 zamiast 1. Zbuduj co najmniej trzy takie fixture z prawdziwie obliczonym wynikiem, nie hardcode KPI.
- Testy: brak rozwiązania, konflikt, pojemność współdzielona, zbyt duża grupa, brak ratownika, bufor, elastyczność, deterministyczny tie-break, niezaspokojone żądanie, porównanie baseline, limit runtime, małe fixture sprawdzone exhaustive oracle. Report runtime oraz assumptions.

### 3. Dodatkowy wyróżnik tylko jeśli jest czas

Agregacja niespełnionych żądań wg szkoły/typu sportu/godziny. Raport „gdzie brakuje godzin” zamiast wyłącznie historia rezerwacji. Nie deklaruj +50% rzeczywistego efektu. Wskaźniki: assigned requests/total, dodatkowe person-minutes w symulacji, utilization = wykorzystane resource-minutes / dostępne resource-minutes (capacity mode osobno jako person-capacity-minutes), niewykorzystane okna. Porównuj te same okresy i mianowniki.

## P1 — SmartGate Simulator / ESP32

Najpierw programowy symulator (organizator wprost oczekuje symulowania sprzętu). W `packages/device-sim/` zbuduj klienta device API. Uruchom jako osobny proces, który odpyta `/api/v1/devices/:id/commands/next` np. co 0.5–1 s, wysyła heartbeat np. co 5 s i ACK po symulowanym impulsie. Token z env, nie w repo. Zasymuluj drzwi otwarte/zamknięte, brak sieci, niski poziom baterii, timeout, błąd wykonania, duplikat komendy, opóźnienie. Loguj ID i status, nie tokeny/kody. Komenda ma TTL; stara/ponowiona nie daje nowego impulsu. Nie wykonuj polecenia, jeśli nie można zweryfikować jego aktualności. Test z kontrolowanym zegarem.

Po działającym symulatorze zbuduj `edge/esp32/` firmware demonstracyjny dla dostępnego ESP32; pokaz fizyczny tylko za zgodą organizatora. Najpierw ustal model płytki, kamerę, napięcie i prąd elementu wykonawczego, odpowiedni driver, zasilanie i stan bezpieczny. Nie zasilaj elementu wykonawczego bezpośrednio z GPIO. HTTPS z walidacją certyfikatu, token per device, timeout/backoff, watchdog, deduplikacja ID, bezpieczny stan po restarcie, heartbeat, ACK. Najbezpieczniej demo dioda/serwo niskonapięciowe, nie prawdziwy zamek na drodze ewakuacyjnej. Nie podłączaj do instalacji szkoły. Nie opieraj projektu na emulacji NFC w PWA. QR/PIN i przycisk w aplikacji wystarczą; NFC jako opcjonalny adapter. Sam tag NFC nie potwierdza obecności.

## P2 — OpenCV: liczenie przejść, nie wykrywanie twarzy

Tylko po ukończeniu i integracji algorytmu i SmartGate. Python na laptopie/PC (nie na ESP32), `edge/vision/`, OpenCV, tracker z lokalnym krótkotrwałym ID, opcjonalny istniejący model detekcji osób o znanej licencji. OpenCV samo nie rozpoznaje osób niezawodnie; model i tracker trzeba dobrać, wersje przypiąć. Nie pobieraj ciężkiego modelu, jeśli nie ma czasu; pozwól na syntetyczne trajectories / nagranie testowe. Użyj kamery skierowanej na wejście za zgodą, nie szatnie ani przestrzenie uczniów. Bez face recognition, zapisywania klatek, identyfikowania tożsamości. Kamera nie steruje zamkiem.

### Geometria i stan trackera

Zamiast liczyć obiekty w kadrze lub przekroczenie jednej linii, wyznacz dwie bramki/ROI wzdłuż rzeczywistego przejścia: A zewnętrzna, B wewnętrzna, oraz korytarz P między nimi. Używaj punktu u stóp bbox lub stabilnego centroidu, kalibracji dla perspektywy i histerezy. Track state: OUTSIDE_A, IN_CORRIDOR_FROM_A, INSIDE_B (analogicznie od B). Zlicz IN dopiero po przejściu A->P->B w odpowiedniej kolejności, w rozsądnym czasie, z utrzymanym ID i wystarczającą pewnością; OUT w odwrotnym kierunku. Odrzuć track opuszczający korytarz bokiem przed zakończeniem, cofający się do A, stojący na linii i znikający w środku. Przy utracie ID/occlusion oznacz niepewność, nie zgaduj. Debounce i unikalny eventId. Testuj wahania przy linii, dwie osoby razem, boczne odejście z kolejki, zawrócenie, wyjście i ponowne wejście. Licznik nie może rosnąć od każdej klatki.

Emituj tylko `{eventId,observedAt,direction,confidence}` do endpointu kontraktu (opcjonalny) oraz lokalne dane demo. `estimatedOccupancy = max(0, IN-OUT)` z zastrzeżeniem, że start licznika i utracone tracki wpływają na wynik. Porównanie z partySize jest alertem dla operatora, nie dowodem, że weszła konkretna osoba lub że naruszyła regulamin. Nie blokuj wejścia/wyjścia wyłącznie na podstawie CV. Daj tryb replay i fikcyjne trajektorie dla demo bez kamery.

## Git, testy, handoff

Branch `feat/optimizer-edge`. Własne foldery z kontraktu. Agent 2 integruje API i root zależności; Agent 1 wizualizuje wyniki. Przekaż im minimalny przykład wywołania, typy, fixture, uruchamianie symulatora oraz expected output. Uruchom testy i lint/typecheck. Nie obiecuj fizycznej gotowości systemu. Na koniec wypisz działające funkcje, ograniczenia, testy i plan następnego kroku. Jeśli P0 nie działa, przerwij CV i pomóż w integracji.

## Dodatkowy plan demonstracji v0.2

- Najpierw działający algorytm wraz z FIFO i zestawem fixture, następnie symulator. Przekaż agentowi 2 typy i funkcję jak najwcześniej.
- Po integracji uruchom ESP32 z tym samym API i tokenem osobnego urządzenia demo; ustaw krótkie odpytywanie, TTL oraz ACK. Utrata połączenia nie generuje impulsu. Po restarcie nie powtarzaj starej komendy; trwała deduplikacja albo bezpieczna procedura synchronizacji. Nie wyłączaj TLS.
- Fizyczny element wykonawczy tylko na stanowisku demo; niezależna możliwość wyjścia, brak sterowania prawdziwymi drzwiami szkoły. Jeżeli nie ma czujnika pozycji, ACK potwierdza impuls, nie stan drzwi.
- Kamera jest ostatnia: test A→B, odejście w bok, zawrócenie, dwie osoby, wyjście, utrata tracku. Uruchom ją na PC; żadnych danych osobowych ani zapisu klatek. W przypadku rozbieżności wysyłaj alert, nie blokuj przejścia.
