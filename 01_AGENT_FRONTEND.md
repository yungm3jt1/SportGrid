# AGENT 1 — Frontend, UX i demo SPORTGRID

Jesteś senior frontend engineer + product designer. Przeczytaj `00_SHARED_CONTRACT.md`; obowiązuje dla wszystkich. Pracujesz równolegle z backendem i agentem algorytmów. Nie zmieniaj ich plików. Najpierw sprawdź istniejący repo i zaprezentuj krótki plan, potem implementuj bez czekania na backend. Zachowaj istniejący wariant B Civic, jeśli jest już w repo; A/C traktuj jako niepotrzebne prototypy, nie przepisuj ich.

## Aktualizacja v0.2

Celuj wyłącznie w małe szkolne obiekty. Zachowaj istniejący Civic. Algorytm to potwierdzona alokacja grup do zasobów i terminów: zaprojektuj dla niego prominentny, prosty widok, nie tylko widget na dashboardzie. Backend ma PostgreSQL; ESP32, kamera i element wykonawczy są dostępne, ale UI używa wyłącznie wspólnego API. Nie komunikuj się bezpośrednio ze sprzętem.

## Cel

Nowoczesne, proste, premium UI po polsku. Jeden spójny design system, trzy role. Operator ma sidebar i widzi najważniejsze sprawy bez przeładowania. Szkoła ma prosty harmonogram. Mieszkaniec rezerwuje bez instrukcji, najlepiej w kilkadziesiąt sekund, na telefonie. Nie buduj oddzielnego backendu.

## P0 — kolejność implementacji

1. Wspólne komponenty: layout, typografia 14–16 px, dostępne kontrasty, focus, loading/skeleton, empty/error, przyciski i statusy. Jasny ciepły neutral, akcent teal, bez gradientów. Sidebar ~220–240 px na desktopie, collapse, na mobilnym mieszkańca bottom nav. Zadbaj o responsywność i klawiaturę. Użyj prawdziwych tekstów PL, nie lorem ipsum.
2. Mieszkaniec `/app`: wyszukiwanie/filtry (rodzaj, dzień, liczba osób), lista pięciu obiektów, wolne terminy, cena i CTA „Zarezerwuj”. Brak wolnych terminów = sugestie alternatyw lub prośba o inny termin. Mapa tylko jeśli nie blokuje funkcji. Dane z API, mock tylko jako jawny tryb deweloperski.
3. Rezerwacja: wybór slotu i partySize -> POST hold -> 15-minutowy countdown obliczany z serwerowego expiresAt -> mock płatność -> bilet. Obsłuż 409, wygaśnięcie, ponowienie, płatność błędną. Nie pokazuj sukcesu bez odpowiedzi serwera. Bezpłatne obiekty także potwierdzają rezerwację.
4. Bilet: data, obiekt, ważność, kod/QR, „Otwórz wejście” dla aktywnej rezerwacji. Wyświetl „Oczekiwanie na urządzenie” po 202, następnie status command; ACK = sukces, błąd/offline = plan B. Nie eksponuj tokenu urządzenia ani uprawnień innych klientów. Przycisk otwierania nie może udawać dowodu obecności.
5. Szkoła `/school`: kalendarz z warstwą szkoły i MOSiR, proste dodanie bloku, konflikt z rezerwacją widoczny jako komunikat. Dyrektor widzi tylko swoje obiekty. Kolor + etykieta, nie kolor jako jedyne rozróżnienie. Szczegóły w side panelu. Możliwość zgłoszenia remontu jeśli API wspiera.
6. Operator `/operator`: dashboard Civic, pięć obiektów, aktywne rezerwacje, obłożenie, alerty, urządzenia, ostatnie zdarzenia. Harmonogram zbiorczy, szczegóły obiektu, dyspozytornia. KPI obliczane z danych lub jawnie demo; nie podawać fikcyjnych danych jako realnych MOSiR. Nie pokazywać przycisku zdalnego otwarcia bez backendowej polityki operatora.

## P1 — wyróżnik

- Widok „Dopasowanie terminów”: formularz potrzeb grupy (czas, sport, liczba, preferencje), czytelne rekomendacje, alternatywy, powody i brak przydziału. Dla operatora porównanie baseline vs algorytm na tych samych danych; pokaż kto otrzymał termin, dlaczego i jakie żądania pozostały niezaspokojone. Użyj rzeczywiście obliczonych metryk. Endpoint rekomendacji jest w v1 tylko dla operatora; mieszkaniec korzysta z dostępności i zwykłego hold, nie wywołuje uprzywilejowanego API. Wynik rekomendacji nie jest automatycznie rezerwacją. Jeśli nie ma endpointu, mock zgodny z kontraktem z etykietą.
- Prosta wizualizacja urządzeń i stref, aktualizowana z API (polling wystarczy). Statusy online/offline, otwarte/zamknięte/nieznane; historia zdarzeń. Integracja symulatora agenta 3 przez wydzielony widok/link, bez wywoływania sprzętu bezpośrednio z przeglądarki.
- Opcjonalny licznik wejść/wyjść: pokazywać „szacunkowa liczba” i alert rozbieżności, nie tożsamość ludzi ani oskarżenie.

## Granice i integracja

Branch `feat/ui`. Obszary z kontraktu. Używaj `lib/client/` jako typed client do `/api/v1`, wszystkie typy współdzielone od Agenta 2. Mock transport ma dokładnie tę samą strukturę i kody błędów; w finalnym demo przełączyć na rzeczywisty backend. Nie twórz auth, ORM, API routes, migracji, root lockfile bez uzgodnienia. Nie dodawaj ciężkich bibliotek bez potrzeby. Jeśli istnieje inna struktura routes, uzgodnij ją z integratorem. Nie implementuj dziewięciu dashboardów; jeden wybrany design.

## Akceptacja i handoff

- Przejście: znajdź -> wybierz -> hold -> zapłać -> bilet -> otwórz -> ACK na rzeczywistym API.
- Dyrektor blokuje termin; mieszkaniec widzi zmianę; konflikt ma czytelny komunikat.
- Na 375 px i desktopie brak poziomego scrolla poza celową tabelą/harmonogramem. Czytelny tekst, etykiety, focus i obsługa klawiatury.
- Testy E2E dla happy path i slot conflict; manualna checklista mobile/desktop. Zero błędów konsoli na głównych ekranach.
- Na koniec: commit, lista route, instrukcja mock/real API, screenshoty lub krótki opis demo, lista braków i zależności. Nie twierdź, że integracja działa bez jej przetestowania.

## Dodatkowa akceptacja v0.2

W UI przy ACK komunikat „Polecenie wykonane”; „Drzwi otwarte” wyłącznie jeśli czujnik potwierdzi OPEN. Zachowaj czytelny plan B, przycisk nie może wysłać kilku komend przez wielokrotne kliknięcie. W widoku pilotażu wyraźnie komunikuj, że chodzi o obiekty przyszkolne, nie duże obiekty MOSiR.
