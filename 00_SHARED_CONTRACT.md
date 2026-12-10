# SPORTGRID — wspólny kontrakt zespołu (v0.2)

**Przeczytaj przed rozpoczęciem pracy.** Każdy z trzech agentów otrzymuje ten plik oraz swój plik zadania. Projekt: Techni Code Camp #7, MOSiR × Techni Schools, 10–11.12.2026. Termin repozytorium: 11.12, 10:00; speech od 11:30. Dokument jest specyfikacją roboczą, a nie transkrypcją rozmowy z prezesem.

## Potwierdzone decyzje zespołu — v0.2 (10.12.2026)

- **Zakres:** małe i niedostatecznie wykorzystywane obiekty szkolne: Orliki, sale gimnastyczne, małe baseny przyszkolne. Nie Aqua Lublin, Arena Lublin, stadiony ani aquaparki. MOSiR jest operatorem po lekcjach, szkoła zachowuje pierwszeństwo. Pięć obiektów pilotażowych; fikcyjne nazwy, harmonogramy i ceny jawnie oznaczone.
- **Algorytm:** potwierdzony `allocation` — przydział grup i mieszkańców do dostępnych zasobów/terminów, z maksymalizacją liczby zaspokojonych żądań, ograniczeniami szkoły, pojemności i preferencji. Nie optymalizacja rozmieszczania urządzeń. Rdzeń obowiązkowy + algorytm to główne cele produktu; kamera ostatnia.
- **Sprzęt:** zespół potwierdza ESP32, kamerę i element wykonawczy. Nie znamy modeli, napięć, pinów ani rodzaju kamery/elementu wykonawczego. Nie zakładaj ich; sprawdź fizyczny zestaw przed połączeniem. Demonstrator na stole, nie instalacja szkolna. Symulator obowiązkowy; sprzęt fizyczny na demo tylko za zgodą organizatora.
- **Baza:** PostgreSQL (potwierdzona); zachować istniejący ORM lub Prisma, jeden schemat i jedna migracja prowadzona przez agenta 2. Nie tworzyć zastępczej bazy w SQLite/MongoDB.
- **Design:** Civic, jasny, teal, prosty interfejs polski, trzy role. Operator/szkoła — sidebar, mieszkaniec — mobile-first. Zachować istniejący kod designu, nie odtwarzać trzech prototypów.
- **Integracja:** wszystkie dotychczasowe endpointy, typy i nazwy pozostają zgodne z v0.1. Zmiany łamiące kontrakt wyłącznie po wspólnej akceptacji. Ten dokument aktualizuje priorytety i założenia, nie jest transkrypcją rozmowy z prezesem.

## 1. Źródła i zakres

Z oficjalnych slajdów: „Sport po dzwonku”, cel pilotażu +50% wykorzystania popołudniowego, bez naruszania funkcji szkoły. Szkoła jest gospodarzem, MOSiR operatorem po godzinach, gmina finansuje i ocenia pilotaż. Pięć obiektów: dwa Orliki (jeden m.in. przy ul. Husarskiej), dwie sale, jeden basen. Basen wymaga ratowników, kołowrotów, szafek i docelowo integracji ESOK. Sale mają zapewniać dostęp do wejścia, szatni i sali bez udostępniania reszty szkoły. Obowiązkowe: kalendarz z warstwą szkoły i MOSiR, kontrola kolizji, rezerwacja, blokada slotu 15 min, płatność mock/sandbox, bilet z kodem. Rozszerzenia wybieralne: dostęp bez kluczy, check-in i odpowiedzialność, dyspozytor, plan B i raport. Sprzęt symulowany programowo; fizyczny demonstrator wyłącznie jeżeli organizator pozwala. Jury: kod/architektura 25, demo 20, trafność 20, UX 15, speech 10, bezpieczeństwo/potencjał 10. S1 i S2 są wymagane; ich pełne definicje nie zostały dostarczone, trzeba potwierdzić z briefem.

Z notatek zespołu: różnorodność szkół, niski koszt modernizacji, integracje zamiast budowania płatności od zera; aplikacja pozwala otworzyć drzwi, ESP32 odpytuje API, opcjonalne liczenie osób OpenCV z uwzględnieniem wyjścia z kolejki w bok. Priorytet: algorytm rozmieszczania. Zespół potwierdził przydział grup/mieszkańców do obiektów i slotów. Nie przedstawiać tego jako dosłownej wypowiedzi prezesa.

## 2. Produkt i priorytety

SPORTGRID: system, który nie tylko sprzedaje wolne godziny, ale pomaga dopasować popyt do wolnych zasobów szkół, respektując bezpieczeństwo i preferencje mieszkańców. Design Civic: nowoczesny, prosty, po polsku, wspólny design system, sidebar dla operatora i szkoły, mobile-first dla mieszkańca.

- P0: szkoła ustala harmonogram, mieszkaniec widzi faktycznie dostępne terminy, rezerwuje i płaci mock, otrzymuje bilet, operator widzi zdarzenia. API egzekwuje reguły. Pięć obiektów w seedzie. Testy i instrukcja uruchomienia.
- P1: algorytm alokacji (główny wyróżnik, rozwijany równolegle z P0), symulowane otwieranie drzwi, panel urządzeń i awarie. Fizyczny demonstrator ESP32 po działającym API i symulatorze. Rozszerzenia 03 oraz 05 jako plan bazowy.
- P2: anonimowe liczenie wejść/wyjść OpenCV, dodatkowy raport lub optymalizacja inwestycji. Nie blokują P0/P1. Nie obiecujemy fizycznego wdrożenia ani realnego +50% bez danych.

## 3. Współpraca i repozytorium

Najpierw sprawdzić istniejący repo i jego stack. Preferowany: Next.js App Router + TypeScript + Tailwind/shadcn + PostgreSQL (Prisma lub istniejący ORM). Python tylko dla niezależnego modułu wizji, nie dla obowiązkowej ścieżki demo. Nie migrować działającego stacku samodzielnie. Poniższe ścieżki to logiczne granice; jeśli repo ma `src/`, zachować konwencję.

| Właściciel | Branch | Wyłączne obszary zapisu |
|---|---|---|
| Agent 1 | feat/ui | `app/(resident)/`, `app/(school)/`, `app/(operator)/`, `components/`, style, `lib/client/`, testy E2E UI |
| Agent 2 (integrator) | feat/core | `app/api/v1/`, `server/`, `prisma/`, `lib/contracts/`, auth, seed, root config, README, lockfile |
| Agent 3 | feat/optimizer-edge | `packages/optimizer/`, `packages/device-sim/`, `edge/`, ich testy oraz dokumentacja |

Agent 2 zatwierdza root package.json/lockfile, migracje i kontrakt. Agent 3 nie tworzy własnego backendu rezerwacji, Agent 1 nie zapisuje rezerwacji w localStorage jako finalnego rozwiązania. Frontend może zacząć z mock transportem zgodnym z kontraktem. Zmiany wspólne tylko po uzgodnieniu; żadnych force push, resetowania cudzych zmian, nadpisywania całego repo. Każdy commit ma mały zakres. Najpierw wspólny commit kontraktu, potem równoległa praca. Integrator scala przez PR/merge po testach. Jeśli pracujecie w oddzielnych kopiach, każdy pobiera wspólną bazę i pracuje na swojej gałęzi.

## 4. Model domeny (normatywny dla MVP)

- User: id, role `RESIDENT|SCHOOL|OPERATOR|MUNICIPAL`, schoolId?; role gminy może mieć tylko odczyt raportu.
- Facility: id, schoolId, name, kind `PITCH|HALL|POOL`, status `ACTIVE|MAINTENANCE|DISABLED`, addressLabel, coordinates?, timezone `Europe/Warsaw`, rules (maxPeople, requiresStaff, bufferMinutes, bookingMode), resources[], zones[].
- Resource: id, facilityId, name, mode `EXCLUSIVE|CAPACITY`, capacity, priceGrossGrosze, durationMinutes, requiredZoneIds. Orlik/sala = exclusive, basen = capacity (np. tor lub sesja w zależności od seedów). Nie dzielić grup bez zgody.
- ScheduleBlock: id, resourceId, startAt, endAt, type `SCHOOL|OPERATOR|MAINTENANCE`, reason. Szkoła i serwis mają pierwszeństwo. Harmonogram można materializować z prostych reguł tygodniowych; na MVP wystarczą konkretne bloki.
- Booking: id, userId, resourceId, startAt, endAt, partySize, amountGrosze, status `HOLD|CONFIRMED|CANCELLED|EXPIRED|COMPLETED`, holdExpiresAt?, createdAt. `HOLD` blokuje do upływu 15 min. Płatność oddzielna, mock. Nie udawać prawdziwych transakcji.
- AccessGrant: id, bookingId, authorizedZoneIds, validFrom, validUntil, revokedAt?, codeHash. Kod ujawnić tylko uprawnionemu użytkownikowi; nie logować sekretów. Kod nie jest kluczem do wszystkich szkół.
- Device: id, facilityId, zoneId, kind `LOCK|GATE|TURNSTILE|LIGHT|SENSOR`, online, batteryPercent?, lastSeenAt, doorState `OPEN|CLOSED|UNKNOWN`, capabilities[].
- AccessCommand: id, deviceId, grantId, type `UNLOCK`, status `PENDING|ACKED|FAILED|EXPIRED`, expiresAt, createdAt, ackAt?. Komenda jednorazowa z krótkim TTL, nigdy stale `open=true`.
- Event: id, facilityId, type, severity `INFO|WARNING|CRITICAL`, timestamp, actorId?, bookingId?, deviceId?, message, metadata (bez sekretów).
- DemandRequest: id, requestedSport, earliestStart, latestEnd, durationMinutes, partySize, preferredFacilityIds[], maxPriceGrosze?, flexibilityMinutes, createdAt. Opcjonalne, do alokacji.

Daty ISO 8601 UTC, wyświetlanie Europe/Warsaw. Przedziały [start,end), więc 17–18 i 18–19 nie kolidują, chyba że wymagany bufor. Ceny całkowite grosze (0 = bezpłatne). ID string, JSON camelCase. Serwerowy zegar decyduje o ważności. Dane przykładowe oznaczać jako demo, bez prawdziwych danych mieszkańców.

## 5. Kontrakt HTTP v1

Base `/api/v1`. Auth przez sesję dla użytkowników (istniejący mechanizm lub bezpieczne demo sesje), osobny token urządzenia z ograniczeniem do konkretnego deviceId. Nigdy nie ufać roli przekazanej z UI. Sukces JSON zgodny z poniższym opisem, błędy `{ "error": { "code": "SLOT_TAKEN", "message": "Termin jest już zajęty" } }`. Statusy: 400/422 walidacja, 401 brak auth, 403 brak uprawnień, 404 nieznany zasób, 409 konflikt, 410 wygasła blokada, 429 limit prób, 503 urządzenie offline. Dla idempotentnych operacji używać `Idempotency-Key` lub jawnego requestId z unikalnością po stronie serwera. Wszystkie rzeczywiste typy w `lib/contracts/`; Agent 2 publikuje je jako pierwsze.

| Method / route | Wejście | Wyjście |
|---|---|---|
| GET `/me` | sesja | User |
| GET `/facilities` | filtry kind?, schoolId? | `{items: Facility[]}` |
| GET `/availability?facilityId=&from=&to=&partySize=` | zakres UTC | `{items: Slot[]}` gdzie Slot = `{resourceId,startAt,endAt,remainingCapacity,priceGrosze}` |
| GET `/schedule?facilityId=&from=&to=` | operator/szkoła | `{blocks: ScheduleBlock[], bookings: Booking[]}` odpowiednio zanonimizowane |
| POST `/schedule/blocks` | `{resourceId,startAt,endAt,type,reason}` | blok; konflikt z rezerwacją = 409 z listą kolidujących ID dla uprawnionego pracownika |
| POST `/bookings/hold` | `{resourceId,startAt,endAt,partySize}` | `{booking: Booking, serverNow: string}` |
| POST `/bookings/:id/pay` | `{mockPaymentResult:"SUCCESS"|"FAILURE"}` | `{booking: Booking, ticket?: Ticket}`; ponowienie nie tworzy drugiej płatności/grantu |
| GET `/bookings` | sesja, from?, to? | `{items: Booking[]}` z kontrolą zakresu roli |
| GET `/bookings/:id/ticket` | właściciel | Ticket = `{bookingId,validFrom,validUntil,code,authorizedZoneIds}` |
| POST `/bookings/:id/cancel` | `{reason?}` | `{booking: Booking, accessRevoked: boolean}` |
| POST `/access/unlock` | `{bookingId,deviceId,requestId}` | HTTP 202 `{commandId,status:"PENDING",expiresAt}`; status sprzętu osobno |
| GET `/access/commands/:id` | właściciel rezerwacji/operator | `{commandId,status,ackAt?,reason?}` |
| GET `/devices` | facilityId?, uprawniony operator | `{items: Device[]}` |
| GET `/devices/:id/commands/next` | token urządzenia | `{command: {id,type,expiresAt} | null, serverNow}` |
| POST `/devices/:id/commands/:commandId/ack` | `{result:"SUCCESS"|"FAILURE",doorState?,reason?}` | `{status:"ACKED"|"FAILED"}` |
| POST `/devices/:id/heartbeat` | `{doorState,batteryPercent?,firmwareVersion?}` | `{serverNow}` |
| GET `/events` | facilityId?, since?, limit? | `{items: Event[]}` |
| POST `/optimizer/recommend` | `{requests: DemandRequest[],from,to}` dla operatora; backend pobiera aktualne zasoby | `{assignments: Assignment[],unassigned: Unassigned[],metrics: Metrics}` |
| POST `/devices/:id/count-events` | opcjonalnie `{eventId,observedAt,direction:"IN"|"OUT",confidence}` | `{accepted:true}`; deduplikacja eventId |

`Assignment={requestId,resourceId,startAt,endAt,partySize,score,reason}`; `Unassigned={requestId,reason}`; `Metrics={assignedRequests,totalRequests,assignedPersonMinutes,baselineAssignedRequests?,runtimeMs}`. Optymalizator zwraca rekomendacje, nie zapisuje rezerwacji. Zatwierdzanie zawsze przez zwykły endpoint hold z ponowną kontrolą dostępności; optymalizacja nie nadpisuje danych produkcyjnych.

## 6. Reguły bezpieczeństwa i edge cases

- Przydział tylko w oknie MOSiR, bez kolizji z SCHOOL/MAINTENANCE, z buforem i limitami pojemności. Walidacja wszystkich zasobów po stronie serwera.
- Nie dopuszczać do double booking przy równoczesnych żądaniach: transakcja oraz blokada wiersza zasobu / właściwe ograniczenie bazy. Capacity liczyć z aktywnych HOLD i CONFIRMED, nie z cache. Test konkurencyjny jest obowiązkowy.
- HOLD po 15 min wygasa nawet bez uruchomionego crona (lazy expiry przy odczycie/zapisie); płatność po wygaśnięciu odrzucana. Przy anulowaniu opłaconej rezerwacji zapisać status mock zwrotu i odwołać grant/oczekujące komendy.
- Zmiana harmonogramu kolidująca z potwierdzoną rezerwacją: domyślnie 409; operator może przeprowadzić osobny udokumentowany proces anulowania/przeniesienia. Nie usuwać rezerwacji bez powiadomienia.
- Otwarcie drzwi: sprawdzić właściciela, potwierdzoną rezerwację, czas, aktualną politykę szkoły, strefę, urządzenie online oraz brak odwołania. Polecenie nie jest równoznaczne z otwarciem; UI pokazuje sukces dopiero po ACK. Device offline = jawny plan B, nie udawać sukcesu. Nie sterować drogą ewakuacyjną; wyjście niezależne od aplikacji.
- Urządzenie wykonuje krótką jednorazową komendę tylko przed TTL, ACK idempotentny, duplikat nie powoduje kolejnego impulsu. TLS i token per urządzenie, żadnych sekretów w repo. ESP32 jest prototypem, nie certyfikowanym systemem kontroli dostępu. Fizyczny czujnik drzwi i impuls kontrolera to odrębne informacje. Produkcyjne zabezpieczenia i odbiór techniczny poza MVP.
- Licznik z kamery nie identyfikuje osób, nie jest dowodem winy ani jedynym źródłem decyzji o dostępie. Nie stosować rozpoznawania twarzy. Przy niskiej pewności alert do operatora; brak automatycznego ryglowania lub blokowania ewakuacji. Kamera opcjonalna i tylko na kontrolowanym wejściu w demo.

## 7. Dane demo i kryteria akceptacji

Stałe identyfikatory: `pitch-01`, `pitch-02`, `hall-01`, `hall-02`, `pool-01`. Dwa Orliki, dwie sale, jeden basen. Nazwy i ceny fikcyjne, wyraźnie oznaczone. Przynajmniej jedna rezerwacja szkoły, jedna rezerwacja mieszkańca, jeden wolny slot, jeden obiekt serwisowy, jedno urządzenie offline. Seed z datą demo możliwą do konfiguracji, aby nie wygasł nazajutrz. Użytkownik rezerwuje w przyszłości albo demonstrujemy kontrolowany zegar testowy wyłącznie po stronie serwera w środowisku demo.

Scenariusz A (roboczy, nie potwierdzony S1): szkoła publikuje godziny -> mieszkaniec wybiera slot -> hold -> płatność -> bilet -> potwierdzenie w operatorze. Scenariusz B (roboczy): aktywna rezerwacja -> otwarcie w aplikacji -> ESP/symulator odbiera komendę -> ACK -> zdarzenie -> próba dostępu do innej strefy odrzucona. Scenariusz C: konkurencja o slot / brak miejsca -> algorytm proponuje inny obiekt i wyjaśnia dlaczego. Scenariusz D: offline urządzenia -> brak fałszywego sukcesu -> kontakt z operatorem.

Wymagane testy: overlap szkoły, dwa jednoczesne hold na exclusive, capacity, hold expiry, idempotencja płatności, anulowanie, złe role, zła strefa, expired grant/command, duplikat ACK, niedostępne urządzenie, optymalizator z konfliktem i brakiem rozwiązania, jeden pełny E2E. Dane i wyniki symulacji jawnie oznaczone. README: setup, env.example, migrate/seed, uruchomienie, testy, role demo, opis algorytmu i kompromisy.

## 8. Plan integracji

Od teraz: Agent 2 publikuje kontrakt i seed ID; Agent 1 buduje UI z mockami; Agent 3 tworzy czysty algorytm i symulator. Po 2–3h pierwszy wspólny przebieg. Do wieczora pełny P0. Potem optymalizator i dostęp, następnie testy oraz polish. Kamera wyłącznie po zielonym P0/P1. Na 11.12 przed 10:00 zamrozić funkcje, uruchomić projekt od zera, sprawdzić repo i mieć lokalny backup demo. Speech: problem, rezerwacja, algorytm, bezpieczne otwarcie, KPI, ograniczenia.

## 9. Uzgodniony test integracji fizycznej

1. Agent 2 wystawia działające API na adresie osiągalnym dla urządzenia w izolowanej sieci demo; telefon/ESP używają poprawnie skonfigurowanego HTTPS i zaufanego certyfikatu. Nie wyłączać weryfikacji TLS. Token urządzenia poza repo. Jeśli sieć/certyfikat zawiedzie, użyć symulatora.
2. Agent 1 wywołuje `POST /access/unlock` z biletu; UI oczekuje na status komendy. Agent 3 odpytuje `commands/next`, sprawdza TTL/ID, wykonuje ograniczony impuls elementu demonstracyjnego i wysyła ACK. Nie deklarować fizycznego otwarcia bez czujnika potwierdzającego stan.
3. Test: aktywna rezerwacja, brak rezerwacji, odwołana, zła strefa, utrata sieci, powtórzenie komendy, restart. Nie podłączać nieznanych obciążeń bez odpowiedniego drivera, zasilania i zabezpieczeń.
4. OpenCV działa na laptopie/PC (nie zakładać inferencji na ESP32); kamera liczy anonimowe przejścia, wysyła tylko zdarzenia. Weryfikacja liczby jest szacunkiem/alertem, nie blokadą drzwi. Zapasowy replay syntetyczny.
5. Wspólne demo: przykład gdzie FIFO przegrywa z alokacją -> hold -> płatność mock -> bilet -> komenda -> ACK -> log. Pokazać rzeczywiste wyniki obliczeń oraz jawnie rozróżnić sprzęt, symulację i dane demo.
