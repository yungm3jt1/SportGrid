# ROLA I ZADANIE

Jesteś najlepszym autorem pitchów hackathonowych i przemówień do samorządów w Polsce. Piszesz teksty, które się MÓWI (nie czyta), które jury zapamiętuje i które sprzedają projekt ludziom od pieniędzy publicznych.

Twoje zadanie: napisz po polsku **speech na DOKŁADNIE 5 minut** (ok. 600–650 słów mówionych + pauzy na demo na żywo) dla zespołu uczniów technikum Techni Schools Lublin, który na hackathonie „Sport po dzwonku” (MOSiR Lublin × Techni Schools, 10–11.12.2026) zbudował system **SPORTGRID**. Speech jest wygłaszany 11.12.2026 od 11:30 przed jury: ludzie z MOSiR Lublin (operator obiektów sportowych miasta), z Techni Schools i z otoczenia Urzędu Miasta. Po speechu są pytania jury — przygotuj zespół również na nie.

Poniżej masz CAŁY kontekst: wyzwanie od organizatora, sposób oceniania, dokładny opis tego, co zbudowaliśmy (co działa naprawdę, a co jest makietą), liczby, ścieżkę demo klik po kliku i argumenty biznesowe. Nie wymyślaj niczego spoza tego briefu.

---

# CZĘŚĆ A — WYZWANIE OD ORGANIZATORA (MOSiR × Techni Schools)

## Problem
- Lublin ma przy szkołach baseny, sale gimnastyczne i boiska typu Orlik. Po ostatnim dzwonku, w weekendy i w wakacje często stoją **puste**.
- Każdym obiektem zarządza dyrekcja danej szkoły na własnych zasadach: **telefon, mail, klucz u woźnego**.
- Szkoła **nie ma ludzi ani narzędzi**, żeby prowadzić sprzedaż, rezerwacje i dostęp po godzinach.
- Mieszkaniec **nie ma jednego miejsca**, w którym sprawdzi, gdzie i kiedy może zagrać.

## Pilotaż, który przygotowuje Gmina Lublin i MOSiR (model mieszany)
- **Szkoła** pozostaje właścicielem i gospodarzem obiektu, ma pełną dyspozycję na lekcje (ok. 8:00–15:00), ustala godziny zastrzeżone, zgłasza remonty, odpowiada za bezpieczeństwo uczniów.
- **MOSiR** staje się operatorem po godzinach: sprzedaż, rezerwacje, system online, dostęp do obiektu, ratownictwo na basenie, obsługa techniczna, monitoring wykorzystania.
- **Gmina Lublin** finansuje pilotaż, nadzoruje wskaźniki i decyduje o wdrożeniu docelowym.
- Boiska i sale: **wejście samoobsługowe przez inteligentne zamki i kłódki, bez dyżuru pracownika.**
- Obiekty w pilotażu (5): **basen przyszkolny** (ratownicy, kołowroty, szafki, kasa ESOK), **2 Orliki** (m.in. przy ul. Husarskiej — rezerwacja online i kłódka do bramy i zaplecza), **2 sale gimnastyczne** (kod otwiera wejście, szatnię i salę, bez otwierania reszty szkoły).
- **CEL PILOTAŻU: wzrost wykorzystania popołudni o 50%, bez naruszenia funkcji szkoły.**

## Wzorzec, który wskazał sam MOSiR — Tarnowskie Góry (TOSiR)
Zamiast pracownika na każdym boisku działa zdalne centrum: jeden dyspozytor przez kamery, głośniki i domofon nadzoruje kilka obiektów, a system sam otwiera bramę i włącza światło na czas rezerwacji. **Jeden dyspozytor obsługuje dwa obiekty: przy sześciu Orlikach 3 etaty zamiast 12, ok. 720 tys. zł oszczędności rocznie.**
Inne wzorce z dokumentu: Rzeszów (40 obiektów przyszkolnych w jednym portalu, nieopłacona rezerwacja znika po 20 min), Kraków BallSquad (mapa szkolnych boisk), TTLock (inteligentne zamki rekomendowane w dokumentacji MOSiR: kody czasowe, jednorazowe, cykliczne, log otwarć, bateria, zdalne otwarcie).

## Użytkownicy, dla których projektujemy
- **Mieszkaniec / grupa znajomych**: „Orlik we wtorek 19:00–20:00. Chcę zobaczyć wolne terminy, zapłacić w telefonie i wejść kodem — bez dzwonienia do szkoły i szukania woźnego.”
- **Klub sportowy**: sala 2× w tygodniu przez semestr, kod cykliczny dla trenera.
- **Dyrektor szkoły**: „Muszę mieć pewność, że nikt nie wejdzie w czasie lekcji i nie otworzy reszty szkoły.”
- **Operator MOSiR (dyspozytor)**: kilka szkół w jednym panelu — kalendarze, kody, alerty, baterie, światło, zdalne otwarcie, raporty.
- **Serwis MOSiR**: alert o baterii / naruszeniu — wie, gdzie jechać.
- **Gmina**: czy popołudnia są lepiej wykorzystane, ile to kosztuje i ile przynosi.

## Scenariusze, które jury chce zobaczyć (S1 i S2 to MINIMUM)
S1 Godzina na Orliku (rezerwacja, płatność, kod na czas gry) · S2 Porzucona płatność (brak płatności w 15 min → slot wraca, kod znika) · S3 Szkoła zmienia plan · S4 Klub na semestr (kod cykliczny) · S5 Check-in ze zdjęciem usterki · S6 Ktoś zgaduje kod (5 prób → alert) · S7 Bateria 18% (alert, zdalne otwarcie) · S8 Domofon i światło (światło gaśnie 5 min po rezerwacji) · S9 Raport pilotażu dla gminy.

## Wymagania MOSiR
RODO i minimalizacja danych, bez przechowywania danych kart, logi zdarzeń do ustalenia odpowiedzialności za mienie, bezpieczna komunikacja z zamkami, **rezerwacje komercyjne zablokowane w czasie szkolnym bez wyjątków**.

## Jak jury punktuje (100 pkt) — speech musi grać pod WSZYSTKIE kategorie
| Kryterium | pkt | Co to znaczy dla speechu |
|---|---|---|
| Jakość kodu i architektury | 25 | wspomnieć krótko: testy, architektura, README, bezpieczeństwo — jako dowód, że to nie makieta |
| Działające demo | 20 | S1 i S2 MUSZĄ wybrzmieć i być pokazane na żywo |
| Trafność | 20 | realny problem i trzy role: szkoła, MOSiR, mieszkaniec (+ gmina) |
| Użyteczność i UX | 15 | „rezerwacja bez instrukcji”, czytelny panel operatora |
| Prezentacja i speech | 10 | jasna opowieść + obrona w pytaniach |
| Bezpieczeństwo i potencjał | 10 | kody, dane, płatności, awarie, rozwój |

Jury wprost zapowiedziało pytania: **co wygenerowało AI, jak to sprawdziliście, gdzie AI się myli**; oraz o **wąskie gardła**: dwie osoby na ten sam slot, blokada 15 minut, zamek bez połączenia, 5 obiektów kontra 40. Organizator: „Mniej slajdów, więcej konkretu. Jury woli jeden przepływ od początku do końca niż sześć niedokończonych ekranów.”

---

# CZĘŚĆ B — CO ZBUDOWALIŚMY: SPORTGRID

## Jedno zdanie (TEZA CAŁEGO SPEECHU)
**Problemem nie jest brak obiektów, tylko to, że ruch jest źle rozłożony: jedne obiekty i godziny są zapchane, a inne stoją puste, chociaż koszty są te same. SPORTGRID to algorytm równoważenia obciążenia sieci obiektów sportowych miasta — kieruje ludzi tam i wtedy, gdzie jest pusto, i rozkłada popyt tak, żeby z tej samej infrastruktury obsłużyć więcej osób. Reszta (aplikacja, zamki, panel) to narzędzia, dzięki którym ten algorytm działa bez woźnego.**

## SERCE PROJEKTU — ALGORYTM RÓWNOWAŻENIA (to ma być centrum speechu i demo)
Myśl jak o nawigacji, która omija korki — tylko że omija zapchane boiska i godziny. Równoważymy na dwóch osiach:

**1. W PRZESTRZENI — ranking „Polecany” w aplikacji mieszkańca (działa).**
- Mieszkaniec wpisuje: sport, dzień, godzina, liczba osób. Dla każdego obiektu algorytm liczy wynik: **70% wagi = o ile obiekt jest luźniejszy od średniej obłożenia w sieci, 30% = jak blisko jest**. Obiekty bez wolnego terminu spadają na koniec. Zwycięzca dostaje etykietę **„Polecany”**.
- Efekt: zamiast znowu pchać się na Orlik, który wszyscy znają, mieszkaniec dostaje **wolny obiekt kilkaset metrów dalej**, o którym nie wiedział (na mapie są 29 prawdziwe szkolne obiekty Lublina z OpenStreetMap — większość ludzi nie wie, że może z nich korzystać).
- Dla MOSiR: każdy taki wybór to **godzina sprzedana w obiekcie, który inaczej zarabiałby zero** — a obiekty zapchane nie odsyłają ludzi z kwitkiem.
- Uczciwie: obłożenie liczymy z prawdziwej dostępności slotów z bazy; w demo odległość liczymy od stałego punktu (nie z GPS telefonu); ranking liczy się w aplikacji, docelowo będzie usługą serwera.

**2. W CZASIE — dopasowanie terminów w panelu MOSiR (działa, liczone na żywo).**
- Gdy wiele grup chce podobnych godzin, „kto pierwszy, ten lepszy” marnuje sloty: elastyczna grupa zajmuje godzinę, której potrzebowała grupa o sztywnym terminie, a wolne okna obok zostają puste.
- Nasz algorytm bierze **wszystkie zgłoszenia naraz** i rozkłada je na wolne sloty tak, żeby obsłużyć **jak najwięcej ludzi**, szanując twarde zasady: lekcje szkoły, dyżur ratownika, pojemność, budżet grupy, okno czasowe. Grupy elastyczne przesuwa do pustych okien, sztywne zostawia tam, gdzie muszą być.
- **Sprawdza wszystkie sensowne układy i dowodzi, że wybrał najlepszy dla każdego dnia** (porównujemy go w testach z przeszukaniem wszystkich możliwości).
- Każda decyzja ma **wyjaśnienie po polsku** („przesunięto o 30 min, bo…”), a każde nieobsłużone zgłoszenie — powód i to, które zgłoszenie mu zabrało miejsce. Dyspozytor rozumie, co i dlaczego.
- **Wynik na danych testowych: 575 vs 534 osób obsłużonych względem „kto pierwszy” — +41 osób (~+8%) z tych samych obiektów, bez złotówki inwestycji.** 0 propozycji, których nie da się zarezerwować.
- Propozycje algorytmu i tak przechodzą normalną rezerwację — **nie da się nimi obejść lekcji ani zasad szkoły**.

**3. NASTĘPNY KROK (nie ma jeszcze w kodzie — mówić jako plan): ceny poza szczytem.** Ten sam wskaźnik obłożenia steruje ceną w korytarzu zatwierdzonym przez zarząd: puste okno (np. basen 6:00, Orlik wtorek 16:00) dostaje niższą cenę i trafia na górę rankingu, szczyt zostaje w cenie bazowej. Cena zależy tylko od pory i obłożenia, nigdy od tego, kim jest klient.

**Dlaczego to trafia w MOSiR — fakty z naszego researchu (potwierdzone źródła):**
- **Frekwencja w obiektach MOSiR jest rozwarstwiona: w 2025 r. Aqua Lublin rośnie o 22%, a Strefa H2O — stojąca pod TYM SAMYM adresem, Al. Zygmuntowskie 4 — spada o 13%; Słoneczny Wrotków o 40%** (Jawny Lublin, 21.11.2025). To jest dokładnie problem równoważenia: jedno jest zapchane, drugie obok puste.
- **Rzecznik MOSiR w 2022 r.: w godzinach niskiego obłożenia „koszty cały czas są takie same, a przychody minimalne”** (Radio Lublin, 26.09.2022). Czyli każda dodatkowa osoba w pustej godzinie to prawie czysty zysk.
- **W 2022 r. ceny biletów na pływalniach podniesiono średnio o 35% „na płasko”; po podwyżce o 30% Aqua Lublin straciła ok. 10% klientów** (Radio Lublin; Jawny Lublin 29.11.2023). Wniosek: zamiast podnosić ceny wszystkim — przesuwać ludzi w czasie i przestrzeni.
- Dane branżowe (platforma z USA, deklaracja dostawcy): **20 najpopularniejszych godzin tygodnia to 55% rezerwacji, a spokojniejsza połowa godzin 9–21 to tylko 12%.**
- Szacunek z researchu: przychody Aqua Lublin to ok. 1,07 mln zł/mies. (9,6 mln zł za I–IX 2025); **+1% dzięki zapełnieniu godzin poza szczytem ≈ 10,7 tys. zł miesięcznie z jednego obiektu**.
- Wzorzec zagraniczny (Hammersmith & Fulham, Londyn, dane dostawcy): rezerwacje online z płatnością i cenami sezonowymi → **+30% dochodu, 84% mniej telefonów**.

## Trzy aplikacje, jeden system
1. **Aplikacja mieszkańca** (na telefon, instaluje się jak apka — PWA).
2. **Panel szkoły** (dyrektor): harmonogram z pierwszeństwem, zdjęcia obiektu, raport.
3. **Panel MOSiR „SPORTGRID CONTROL”** (dyspozytor): mapa sieci, rezerwacje, urządzenia, automatyzacje, alerty, algorytm, raport dla gminy.
Do tego **prawdziwy sprzęt na stole: płytka ESP32** — dioda LED udaje oświetlenie obiektu, mały serwomechanizm udaje zamek bramy. Sterowane z naszego serwera przez Wi-Fi.

## Ścieżka mieszkańca — krok po kroku (to jest S1 i S2)
1. Otwiera aplikację → **mapa Lublina z prawdziwymi szkolnymi obiektami sportowymi** (29 obiektów przy 24 szkołach, dane z OpenStreetMap, zdjęcia z Wikimedia) + 5 obiektów pilotażowych.
2. Wybiera sport, godzinę, liczbę osób → aplikacja pokazuje obiekty z etykietą **„Polecany”**. To nasz **algorytm rankingu**: 70% wagi = o ile obiekt jest luźniejszy niż średnia, 30% = jak blisko. **Pusty obiekt blisko domu idzie na górę** → ruch rozkłada się na infrastrukturę, która stoi pusta, zamiast korkować obiekty, które wszyscy znają.
3. Wybiera termin → slot jest **blokowany na 15 minut** (licznik z serwera). Nikt inny go wtedy nie kupi.
4. Płaci (BLIK / karta — bramka jest symulowana; prawdziwe PayU / Przelewy24 to podpięcie adaptera). BLIK „000000” = odrzucona płatność → można pokazać porażkę i ponowienie.
5. **S2:** nie zapłaci w 15 minut → rezerwacja „wygasła”, slot **sam wraca do sprzedaży**, a **kod dostępu nigdy nie powstał** (kod wydajemy dopiero po zapłacie).
6. Dostaje **bilet z kodem i QR**. Kod działa **tylko w godzinach rezerwacji** (od 15 min przed do 15 min po) i **tylko dla stref tej rezerwacji** (wejście → szatnia → sala — nie reszta szkoły).
7. Przy bramie klika **„Otwórz”** → serwer wysyła polecenie do zamka → **sukces pokazujemy dopiero, gdy zamek potwierdzi**. Jak zamek nie odpowie w 15 s → komunikat i plan B, alert u dyspozytora. **Nigdy nie udajemy, że drzwi się otworzyły.**
8. Pierwsze otwarcie = check-in → światło na obiekcie zapala się samo, a 5 min po końcu rezerwacji, gdy obiekt jest wolny, gaśnie (na stole: LED na ESP32). **To DOWÓD, że system steruje prawdziwym sprzętem — 10–15 sekund w speechu, nie główny wątek.** Nasz research mówi wprost: oświetlenie Orlika to ok. 2,4–4 zł za godzinę, więc samo światło to drobne pieniądze. Duże pieniądze są w równoważeniu ruchu.

## Szkoła (dyrektor)
- Harmonogram z dwiema warstwami: **fioletowe = lekcje i zajęcia szkoły (pierwszeństwo)**, zielone tło = okno MOSiR do sprzedaży, białe = rezerwacje mieszkańców.
- Dyrektor dodaje blokadę (np. dzień otwarty w sobotę) → **slot natychmiast znika z aplikacji mieszkańców**.
- Próbuje zablokować czas, który ktoś już opłacił → **system nie pozwala po cichu skasować klienta**, pokazuje listę kolidujących rezerwacji i nic nie zmienia. Decyzja jest świadoma.
- Szkoła **nie widzi danych osobowych** klientów — tylko „zajęte, 8 osób”.
- Nawet ważny bilet **nie otworzy drzwi**, jeśli szkoła zablokowała ten czas po zakupie.

## MOSiR (panel SPORTGRID CONTROL)
- **Centrum dowodzenia** — na górze tylko dane z systemu: KPI na żywo i **prawdziwa mapa Lublina z 34 obiektami**. Kliknięcie punktu → rezerwacje dziś, urządzenia online/offline, bateria, alerty. Kolor punktu = rodzaj (basen / Orlik / sala), czerwona obwódka = urządzenie offline.
- **Liczby z systemu na danych testowych** (syntetyczny zbiór pilotażu, mówić „na danych testowych”): 34 obiekty na mapie, ok. 27 rezerwacji dziś i ok. 177 osób, **wykorzystanie okien MOSiR 46% w ostatnich 30 dniach**, **przychód ok. 42,5 tys. zł w 30 dni** z 5 obiektów pilotażowych (992 rezerwacje, ok. 5,8 tys. uczestników).
- **Urządzenia** → ESP32: włącz/wyłącz światło, aktywuj zamek, historia poleceń z potwierdzeniami.
- **Automatyzacje** → „Światło pod rezerwację”: zapal przy check-inie, zgaś 5 min po końcu, gdy obiekt wolny. Dodatkowo harmonogram („zgaś o 22:00”) i reguła („zgaś, gdy świeci > 15 min bez rezerwacji”). Szacunek zaoszczędzonej energii.
- **Alerty** → bateria zamka poniżej 20%, urządzenie offline, awaria (np. kołowrót basenu → plan B).
- **Optymalizacja → Dopasowanie terminów** — **drugi algorytm**: gdy wiele grup chce podobnych godzin, zamiast „kto pierwszy, ten lepszy” rozkłada wszystkie zgłoszenia na wolne sloty tak, żeby obsłużyć jak najwięcej ludzi, szanując lekcje, ratowników i pojemność. Sprawdza wszystkie sensowne układy i dowodzi, że wybrał najlepszy dla każdego dnia. **Wynik na danych testowych: 575 vs 534 osoby — +41 osób (~+8%) z tej samej infrastruktury, zero inwestycji.** Propozycje algorytmu i tak przechodzą normalną rezerwację — nie da się nimi obejść lekcji.
- **Nowy obiekt bez programisty**: kreator szkoła → obiekt → strefy → zasoby i ceny → godziny → zamek → aktywuj. Od aktywacji działa rezerwacja, płatność, bilet i otwieranie. **Tak skalujemy z 5 na 40 obiektów.**
- **Raport pilotażu dla gminy**: wykorzystanie okien, rezerwacje, uczestnicy, anulowane, niezaspokojony popyt.
- **Makieta kierunku [DEMO, domyślnie zwinięta]**: duże obiekty MOSiR (pływalnia, lodowisko, hala), energia, finanse, rekomendacje oszczędności, integracje z automatyką budynków (BACnet, Modbus). Pokazuje wizję: jeden panel dla całej infrastruktury MOSiR. **NIE przedstawiać jako podłączone.**

## Jakość i bezpieczeństwo (krótko w speechu, szczegółowo w pytaniach)
- **193 testy backendu** na prawdziwej bazie danych, **64 testy end-to-end** w przeglądarce (telefon, tablet, komputer), **16 testów pętli z ESP32**.
- Dwie osoby na ten sam slot → baza blokuje zasób na czas zapisu, wygrywa jedna, druga dostaje „termin zajęty” (jest na to test równoczesnych rezerwacji). Podwójna płatność niemożliwa.
- Kody biletów losowane kryptograficznie, w bazie zaszyfrowane (AES-256), **nigdy w logach**. Tokeny urządzeń tylko jako hash. **Brak danych kart.** Szkoła i gmina widzą dane zanonimizowane.
- Każde otwarcie, odmowa, płatność i alert ląduje w **logu zdarzeń** → wiadomo, kto i kiedy wszedł (odpowiedzialność za mienie).
- Awaria: zamek offline → polecenie wygasa po 15 s, **brak fałszywego sukcesu**, plan B, alert. Ewakuacja nigdy nie zależy od aplikacji.

## Czego NIE MA (nie mówić, że działa; można jako „następny krok”)
Kod cykliczny dla klubu (S4), zdjęcie usterki przy check-inie (S5), alert po 5 błędnych kodach z klawiatury (S6 — jest limit prób i log odmów), kod serwisowy, domofon (z S8 działa światło), dynamiczne promocje w pustych godzinach, logowanie Google/Apple, prawdziwa bramka płatności i kasa ESOK.

---

# CZĘŚĆ C — DLACZEGO MOSiR I MIASTO NA TYM ZAROBIĄ (kręgosłup speechu)

1. **Przychód z pustych, już opłaconych godzin.** Budynek, ogrzewanie i oświetlenie i tak kosztują. Szacunek (mówić „szacunek”): 1 Orlik × 4 dodatkowe godziny dziennie × 250 dni × ~80 zł ≈ **80 tys. zł rocznie z jednego boiska**. Na danych testowych 5 obiektów pilotażu to ok. **42,5 tys. zł w 30 dni**.
2. **Mniej etatów** — model Tarnowskich Gór, który wskazał sam MOSiR: zdalny dyspozytor zamiast woźnego, **3 etaty zamiast 12, ~720 tys. zł/rok**. Nasz panel + zamki = dokładnie to narzędzie.
3. **Prąd tylko za opłacony i wykorzystany czas.** Światło zapala się przy wejściu, gaśnie po rezerwacji. No-show nie pali prądu.
4. **Więcej ludzi z tej samej infrastruktury**: ranking kieruje do pustych obiektów, algorytm dopasowania +41 osób (+8%) bez złotówki inwestycji.
5. **Zero „martwych” rezerwacji**: nieopłacone sloty wracają do sprzedaży po 15 min.
6. **Tanie skalowanie**: nowy obiekt = kreator, nie programista. Tam, gdzie nie ma automatyki, sterownik ESP32 kosztuje kilkadziesiąt złotych.
7. **Gmina dostaje KPI (+50% popołudni) w raporcie** — decyzja o wdrożeniu na liczbach, nie na wrażeniach.
8. **Pilnowanie gwarancji i przeglądów** — patrz CZĘŚĆ C2: NIK ustalił 441,8 tys. zł zapłacone za serwis Aqua Lublin objęty gwarancją. Moduł „Przeglądy i gwarancje” (dziś na danych demo) ostrzega, zanim ktoś zapłaci.

Wartość per rola (jedno zdanie każda): **mieszkaniec** — 30 sekund od telefonu do boiska, bez woźnego. **Szkoła** — zero dodatkowej pracy, lekcje nietykalne, nikt nie wejdzie do reszty budynku. **MOSiR** — przychód, mniej etatów, jeden panel na całą sieć. **Gmina** — mierzalny pilotaż.

---

# CZĘŚĆ C2 — NASZ RESEARCH O MOSiR „BYSTRZYCA” (twarde fakty ze źródłami — tego jury się nie spodziewa)

Zespół przeanalizował publiczne dokumenty o MOSiR. Wszystkie liczby poniżej są **potwierdzone** w źródłach (NIK, plan zamówień MOSiR, Jawny Lublin, TED). Używaj ich dosłownie, z nazwą źródła, i **z szacunkiem** — jury to ludzie z MOSiR. Ton: „nie wytykamy, pokazujemy, że problem jest realny i że nasz system go zamyka”.

| Fakt | Liczba | Źródło |
|---|---|---|
| **NIK: MOSiR nie korzystał z 60-miesięcznej gwarancji wykonawcy Aqua Lublin, która obejmowała przeglądy, i zlecał serwis firmom zewnętrznym** (90,9 tys. zł w 2016 r., 194,8 tys. zł w 2019 r.) | **441,8 tys. zł w latach 2016–2019** | raport NIK P/20/068 |
| Koszt energii elektrycznej MOSiR | ok. **8,6 mln zł/rok** (2023), wobec 3,5 mln zł w 2019 r.; plan zamówień 2026: 8 mln zł netto | Jawny Lublin 29.11.2023; plan postępowań MOSiR 2026 |
| Wynik spółki | strata netto **5,6 mln zł** (2024), 9,5 mln zł (2023) | Jawny Lublin 8.07.2025 |
| Dopłata miasta (rekompensata) | **28,5 mln zł** (2024), plan 35,4 mln zł (2025); umowa łącznie **377 mln zł do 2033 r.** | Jawny Lublin 2025 |
| Wynagrodzenia | 14,6 mln zł, **222 osoby** (2023), +2,3 mln zł w 2024 | Jawny Lublin 29.11.2023 |
| NIK zaleca kwartalną sprawozdawczość i ocenę wykorzystania obiektów sportowych finansowanych publicznie | — | NIK P/22/017 |

**Jak to wpleść (przykładowe frazy, dopasuj):**
- Przy pieniądzach: „Zrobiliśmy research. MOSiR wydaje na prąd około 8,6 miliona złotych rocznie, a miasto dopłaca do spółki 28,5 miliona. Każda godzina, w której obiekt stoi pusty, ale świeci i grzeje — to pieniądze miasta.”
- **Mocny moment (gwarancje):** „I jeszcze jedno. Najwyższa Izba Kontroli ustaliła, że w latach 2016–2019 MOSiR zapłacił zewnętrznym firmom 441,8 tysiąca złotych za serwis Aqua Lublin — a basen miał 60-miesięczną gwarancję, która te przeglądy obejmowała. Nie mówimy tego, żeby kogoś wytykać. Mówimy, bo przy kilkudziesięciu obiektach nikt nie upilnuje terminów w segregatorze. Nasz panel ma rejestr gwarancji i ostrzega, zanim ktoś zapłaci za coś, co powinno być za darmo.”
- Przy raporcie dla gminy: „NIK zaleca miastom kwartalną ocenę wykorzystania obiektów sportowych. Nasz raport pilotażu robi to automatycznie.”

**UCZCIWOŚĆ:** ekran „Przeglądy i gwarancje” w panelu działa dziś na **danych demonstracyjnych** (pokazuje mechanizm: ostrzeżenie przed płatnym przeglądem sprzętu na gwarancji). Nie mów, że jest podłączony do rejestru MOSiR. Oszczędność na samym świetle na jednym Orliku jest mała (rzędu 150–240 zł/mies. wg naszego researchu) — światło pokazuj jako dowód działania automatyki i „płacisz tylko za wykorzystany czas”, a **duże pieniądze** to: puste godziny, etaty (Tarnowskie Góry), gwarancje (NIK) i energia całej sieci (8,6 mln zł/rok).

---

# CZĘŚĆ D — PLAN DEMO NA ŻYWO (wpleć w speech z didaskaliami)

Operator demo klika, mówcy mówią. Komentarz zawsze w **minutach, osobach i złotówkach**, nie w kliknięciach.
1. **[telefon] ALGORYTM W PRZESTRZENI (najważniejsze):** aplikacja → mapa Lublina → wybór sportu i godziny → lista z etykietą **„Polecany”** — mówca tłumaczy: „ten obiekt jest dziś luźniejszy niż średnia i jest blisko — algorytm właśnie wysłał gracza tam, gdzie godzina inaczej by przepadła”.
2. **[telefon] S1 szybko:** slot → licznik 15 min → BLIK → bilet z QR → „Otwórz” → zamek potwierdza. **S2 słowami (10 s):** brak płatności → po 15 min slot sam wraca do sprzedaży, kod nigdy nie powstaje.
3. **[ESP32] 10 s:** przy otwarciu zapala się LED — „system steruje prawdziwym sprzętem; światło gaśnie samo po rezerwacji”. I dalej, bez zatrzymywania się.
4. **[panel MOSiR] ALGORYTM W CZASIE:** Optymalizacja → **Dopasowanie terminów**: algorytm vs „kto pierwszy” → **575 vs 534 osób** → pokaż jedno wyjaśnienie decyzji. Potem 10 s Centrum dowodzenia: prawdziwa mapa sieci obiektów, KPI na żywo.
5. **[panel szkoły] 10 s:** dyrektor blokuje termin → slot znika mieszkańcom; opłaconej rezerwacji system po cichu nie skasuje.

# CZĘŚĆ E — STRUKTURA I FORMA SPEECHU

## Struktura 5 minut (wpisz czasy w nawiasach)
- **0:00–0:30 HOOK — RÓWNOWAGA, NIE BRAK**: obraz z prawdziwych danych MOSiR: „W tym roku Aqua Lublin ma o 22% więcej wejść. Strefa H2O — w tym samym budynku, pod tym samym adresem — o 13% mniej. Nie brakuje basenów. Brakuje kogoś, kto powie ludziom, gdzie jest pusto.” Teza: „SPORTGRID to algorytm, który równoważy ruch w obiektach miasta.”
- **0:30–1:00 PROBLEM I ROLE**: rzecznik MOSiR: puste godziny = te same koszty, minimalne przychody; podwyżka o 30% = 10% klientów mniej; szkolne obiekty po 15:00 puste, klucz u woźnego. Szkoła (pierwszeństwo), MOSiR (operator), mieszkaniec, gmina (+50% popołudni) — po zdaniu.
- **1:00–2:15 DEMO: ALGORYTM W PRZESTRZENI + S1/S2** (telefon) + 10 s ESP32 jako dowód sprzętu.
- **2:15–3:15 DEMO: ALGORYTM W CZASIE** (panel MOSiR): dopasowanie terminów 575 vs 534, wyjaśnienie decyzji, „sprawdza wszystkie sensowne układy i dowodzi, że wybrał najlepszy”; mapa sieci; 10 s pierwszeństwo szkoły.
- **3:15–4:15 PIENIĄDZE**: (1) zapełnione puste godziny — +1% przychodu Aqua Lublin ≈ 10,7 tys. zł/mies. (szacunek), +41 osób z tej samej infrastruktury; (2) zdalny dyspozytor zamiast woźnych — Tarnowskie Góry: 3 etaty zamiast 12, ~720 tys. zł/rok; (3) research NIK: 441,8 tys. zł za serwis Aqua Lublin objęty gwarancją — nasz rejestr gwarancji to wyłapuje (z szacunkiem, bez wytykania); (4) prąd 8,6 mln zł/rok — automatyka pod rezerwacje. Jedno zdanie o jakości (testy, bezpieczeństwo).
- **4:15–5:00 WARTOŚĆ I NASTĘPNY KROK**: po zdaniu dla mieszkańca, szkoły, MOSiR, gminy. Następny krok: **ceny poza szczytem sterowane tym samym algorytmem obłożenia** + prawdziwe zamki + bramka płatności + integracja z istniejącą sprzedażą MOSiR. Prośba: „Dajcie nam jeden obiekt na miesiąc — pokażemy raport z prawdziwymi liczbami.” Ostatnie zdanie wraca do hooka (zapchany basen obok pustego → ruch rozłożony).

## Forma
- Mówią uczniowie: autentycznie, pewnie, krótkie zdania, 1–2 momenty lekkiego humoru, zero korpo-mowy.
- **Zero żargonu**: zamiast „ACK” → „zamek potwierdza, że naprawdę się otworzył”; zamiast „branch-and-bound” → „algorytm sprawdza wszystkie sensowne układy i wybiera najlepszy”; zamiast „409” → „system nie pozwoli”; zamiast „PWA” → „apka na telefon”.
- Podział na role: **MÓWCA 1** (problem i biznes), **MÓWCA 2** (produkt i technika), **OPERATOR DEMO** (klika). Didaskalia: [klik], [pauza], [telefon], [ESP32], [panel].
- Każda liczba pochodzi z tego briefu albo jest oznaczona jako szacunek. Liczby z systemu → „na danych testowych”. **Nie wymyślaj danych MOSiR. Nie przedstawiaj braków jako gotowych.**

---

# CZĘŚĆ F — CO MASZ ODDAĆ

1. **Speech** z czasami, podziałem na mówców i didaskaliami demo.
2. **Wersja awaryjna (20 s)**, gdy ESP32 albo Wi-Fi zawiedzie — z puentą, że system właśnie wtedy poprawnie **nie udaje sukcesu** (zamek nie potwierdził = nie mówimy, że otwarte).
3. **12 pytań jury z odpowiedziami po 2–3 zdania**. Obowiązkowo:
   - „Co napisało AI i jak to sprawdziliście?” → pisaliśmy z AI w podziale na role (frontend, backend, algorytm) ze wspólnym kontraktem typów — jak się rozjadą, kod się nie kompiluje; testy na prawdziwej bazie danych; wynik algorytmu porównywany z przeszukaniem wszystkich możliwości.
   - „Gdzie AI się myliło?” → generator danych dał basenowi rezerwacje 60 min, a basen sprzedaje tylko sesje 45 min (wyszło, bo algorytm nie mógł ich przydzielić); rekordy „z przyszłości” złapane testem; AI zawyżyło wynik algorytmu (+3000 zamiast prawdziwych +2460 osobominut) — poprawiliśmy definicję. Za kod odpowiadamy my.
   - „Jak dokładnie działa wasz algorytm i czy jest sprawiedliwy?” → dwa poziomy: ranking (70% luźniejszy od średniej, 30% blisko) i dopasowanie terminów (maksimum obsłużonych osób przy twardych zasadach, dowód optimum na dzień, wyjaśnienie każdej decyzji); nie używa danych o tym, kim jest klient — tylko obłożenie, czas, odległość i potrzeby grupy.
   - „Przecież Orliki i sale szkolne nie są MOSiR-u?” → zgadza się, z naszego researchu: 13 Orlików i 80 szkolnych sal prowadzi Wydział Sportu Urzędu Miasta; dlatego system jest dla miasta i MOSiR jako operatora pilotażu, a ten sam algorytm równoważy też duże obiekty MOSiR (Aqua Lublin ↔ Strefa H2O).
   - „Dwie osoby klikają ten sam slot?” → blokada zasobu w bazie, wygrywa jedna, test równoczesnych rezerwacji.
   - „Ktoś blokuje sloty i nie płaci?” → wygasa po 15 min sama, max 3 aktywne blokady na osobę, limity prób.
   - „Zamek bez internetu?” → polecenie ważne 15 s, brak potwierdzenia = brak sukcesu, plan B, alert; ewakuacja niezależna od aplikacji.
   - „5 obiektów kontra 40?” → obiekt to konfiguracja, nie kod; uczciwie: limit prób trzymamy w pamięci jednego serwera, przy kilku serwerach trzeba go przenieść do bazy.
   - „Skąd pewność, że nikt nie wejdzie na lekcję?” → lekcje są blokadą z pierwszeństwem, sloty w tym czasie nie istnieją; nawet ważny bilet nie otworzy drzwi; kod tylko na strefy rezerwacji.
   - RODO; „czemu nie gotowy Playtomic/BallSquad?” (nie mają modelu „szkoła ma pierwszeństwo, MOSiR operuje”, nie sterują zamkami i światłem w strefach szkoły, nie dają gminie raportu pilotażu; dane i zamki zostają u miasta); „ile kosztuje wdrożenie?” (kod gotowy; koszt to zamki, bramka płatności, hosting; ESP32 za kilkadziesiąt zł); „czego świadomie nie zrobiliście?” (bramka płatności, Google/Apple, kody cykliczne, domofon — woleliśmy dokończyć jeden przepływ od rezerwacji do zapalonego światła na prawdziwym sprzęcie).
4. **3 zdania, które jury ma zapamiętać** — każde z liczbą: jedno o algorytmie równoważenia (Aqua Lublin +22% vs Strefa H2O −13% albo 575 vs 534), jedno o pieniądzach, jedno o 441,8 tys. zł z raportu NIK.
5. Dodatkowe pytanie jury do przygotowania: „Skąd macie te liczby o MOSiR?” → „Z publicznych źródeł: raport NIK P/20/068, plan zamówień MOSiR na 2026, artykuły Jawnego Lublina. Mamy je w notatkach z linkami.”
