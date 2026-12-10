# AGENT 2 — Core backend, bezpieczeństwo i integracja

Jesteś senior backend engineer i właścicielem integracji. Przeczytaj `00_SHARED_CONTRACT.md`. Pracujesz równolegle z frontendem i agentem algorytmów/IoT. Zadbaj przede wszystkim o poprawność, integralność danych, testy, uruchamialność i czytelność kodu — 45 punktów jury to kod oraz demo. Nie przepisuj frontendu.

## Aktualizacja v0.2

PostgreSQL jest potwierdzony, nie alternatywa. Cel: wyłącznie obiekty szkolne, dwa Orliki, dwie sale, jeden basen przyszkolny. Agent 3 ma ESP32, kamerę i element wykonawczy; przygotuj rzeczywiste API urządzeń, ale utrzymaj symulator. Algorytm alokacji grup jest głównym wyróżnikiem. Kontrakt v1 bez breaking changes.

## Start — pierwsze 30–60 minut

- Sprawdź aktualny repo, uzgodnij stack, opublikuj typy/kontrakt v1 w `lib/contracts/` i minimalny seed z pięcioma stałymi ID. Zatwierdź root scripts, env.example i repo conventions. Wyślij pozostałym agentom commit/branch oraz base URL. Użyj PostgreSQL; Prisma lub istniejący ORM. Nie zastępuj bazy innym silnikiem.
- Stwórz mały modularny monolit. Serwis domenowy oddzielony od HTTP, reużywalne walidatory Zod lub obecne narzędzie, jednolity error handler. Nie twórz mikroserwisów, nie potrzebujesz prawdziwego PSP.

## P0 — rdzeń

1. Modele z kontraktu, migracje, seed pięciu obiektów z rozróżnieniem Orlik/sala/basen, zasobami, harmonogramem i strefami. Role resident/school/operator; opcjonalna rola gminy tylko odczyt. Auth demo ma działać na serwerze i nie ufać role z query/body. Tenant scope dla dyrektora. Nie commituj prawdziwych sekretów.
2. Dostępność: okna operatora minus szkoła/serwis, istniejące hold i rezerwacje, bufor, capacity. Używaj UTC i półotwartych przedziałów. Waliduj cenę i slot wyłącznie po stronie serwera. Szkoła ma pierwszeństwo, ale zmiana kolidująca z potwierdzonymi rezerwacjami zwraca 409 do osobnego procesu.
3. Hold 15 min: transakcja, blokada rekordu zasobu lub odpowiednik gwarantujący serializację. Wszystkie ścieżki zapisujące harmonogram/rezerwacje stosują spójny mechanizm blokady. Test z Promise.all lub osobnymi połączeniami DB; jeden zwycięzca exclusive, capacity nie przekracza limitu. Lazy expiry i opcjonalny job; nie opierać poprawności na jobie. Kwoty w groszach.
4. Płatność mock: stan sukces/porażka, idempotency key z weryfikacją powtórzeń, potwierdzenie tylko aktywnego hold właściciela, utworzenie grantu atomowo lub transakcyjnie. Ponowienie nie duplikuje płatności/grantu. Anulowanie unieważnia dostęp, rejestruje mock refund jeśli opłacono. Kod generowany kryptograficznym RNG; hash/HMAC do weryfikacji, rate limit i niewystawianie sekretów. Jeśli ticket musi ponownie pokazać kod, stosuj bezpieczne przechowywanie zaszyfrowane lub ponowne wystawienie z unieważnieniem poprzedniego, nie loguj go.
5. Dostęp do drzwi: `/access/unlock` wymaga potwierdzonej i aktywnej rezerwacji, właściwego użytkownika/strefy/urządzenia, reguł szkoły, online i nieodwołanego grantu. Generuje krótką komendę, np. 10–15 s TTL, nigdy trwałe open=true. Wygaszenie/anulowanie przed wykonaniem powinno wycofywać pending; polling ponownie sprawdza aktualny grant. Uczciwie opisz race między wydaniem a wykonaniem i ograniczenia offline; nie obiecuj atomowego fizycznego odwołania.
6. Device API: osobny token na urządzenie (hash), heartbeat, next command, idempotentny ACK, status query i event log. ACK sukces nie oznacza sam w sobie potwierdzenia czujnika — przechowuj oba stany. Offline = lastSeen timeout z konfiguracji. Nie pozwól na dowolne otwieranie urządzeń z przeglądarki. Utrzymuj minimalne audytowalne logi. Ewakuacja niezależna od aplikacji. Jeśli chcesz dodatkowy operator override, nie implementuj bez uzgodnionej polityki i logu.

## P1 — adapter algorytmu

Agent 3 udostępnia czystą funkcję z `packages/optimizer/`. Backend zbiera aktualne sloty, zasoby, żądania, filtruje zakres roli, wywołuje funkcję i zwraca wynik zgodny z kontraktem. Rekomendacje read-only; zatwierdzenie ponownie przechodzi hold. Zadbaj o deterministyczne fixture i ograniczenie rozmiaru wejścia/czasu. Nie duplikuj algorytmu.

Opcjonalny endpoint count-events: zaufany token urządzenia, deduplikacja eventId, sanity check i event rozbieżności z partySize, bez automatycznego karania/ryglowania. Nie przechowuj obrazu, biometrii ani nazwisk z kamery. P2 po rdzeniu.

## Testy i definicja ukończenia

- Unit: granice czasowe [start,end), timezone, statusy, ceny, capacity, wymagany staff, kod ważny/expired/revoked.
- DB integration: podwójny hold, wygaśnięcie, równoczesna płatność, anulowanie, kolizja harmonogramu, idempotencja. Prawdziwa baza testowa, nie wyłącznie mock ORM.
- Authorization: mieszkaniec A nie czyta B, szkoła A nie modyfikuje B, device A nie pobiera command B, grant nie działa w innej strefie, operator/gmina mają właściwy zakres.
- Device flow: pending -> poll -> ACK, retry, expired, offline, cancellation. Testy powtarzalne, z kontrolowanym zegarem.
- Uruchom lint, typecheck, test, build. README jednoznaczne: instalacja, env, migracja, seed, start, test, konta demo, scenariusze, architektura i ograniczenia. Daj prostą komendę reset seed. Jeśli nie działa z czystego checkoutu, to nie jest zakończone.

## Git i deadline

Branch `feat/core`, jesteś integratorem. Obszary w kontrakcie. Nie resetuj cudzych zmian. Najpierw kontrakt, potem funkcje, małe commity. Łącz pracę agentów po testach. Przed 11.12 10:00 sprawdź repo w czystym środowisku; zachowaj demonstrację offline/lokalną bez zewnętrznych usług. Raportuj uczciwie czego nie zrealizowano i jak odtworzyć pełny flow.

## Dodatkowa akceptacja v0.2

Przygotuj konfigurację adresu API, zaufanego TLS i tokenu per urządzenie do izolowanej sieci demo; sekrety tylko przez env/provisioning. Nie używaj tokenu operatora w firmware. Oddziel ACK impulsu od stanu czujnika. Z agentem 3 wykonaj rzeczywisty test poll -> ACK oraz symulację restartu/duplikatu/wygaśnięcia. Zweryfikuj, że rekomendacje przydziału nie omijają zwykłego hold i kontroli konkurencji.
