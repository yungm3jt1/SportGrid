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

## Jedno zdanie
**Miasto nie musi budować nowych boisk — ma setki pustych, już opłaconych godzin. SPORTGRID sprzedaje je mieszkańcom z telefonu, kieruje ludzi tam, gdzie jest pusto, wpuszcza ich bez woźnego i daje MOSiR jeden panel do całej sieci — a szkoła zawsze ma pierwszeństwo.**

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
8. **Pierwsze otwarcie = check-in → światło na obiekcie zapala się samo** (na stole zapala się LED na ESP32).
9. **5 minut po końcu rezerwacji, jeśli obiekt jest wolny → światło gaśnie samo.** Jeśli za chwilę jest kolejna rezerwacja — nie gaśnie. **Jeśli nikt nie przyszedł — światło w ogóle się nie zapaliło (no-show nie pali prądu).**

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

Wartość per rola (jedno zdanie każda): **mieszkaniec** — 30 sekund od telefonu do boiska, bez woźnego. **Szkoła** — zero dodatkowej pracy, lekcje nietykalne, nikt nie wejdzie do reszty budynku. **MOSiR** — przychód, mniej etatów, jeden panel na całą sieć. **Gmina** — mierzalny pilotaż.

---

# CZĘŚĆ D — PLAN DEMO NA ŻYWO (wpleć w speech z didaskaliami)

Ekrany są gotowe w przeglądarce/telefonie. Operator demo klika, mówcy mówią. Komentarz zawsze w **minutach i złotówkach**, nie w kliknięciach.
1. **[telefon]** Aplikacja → mapa → „Polecany” → Orlik/sala → slot (licznik 15 min) → BLIK → bilet z QR → „Otwórz” → „zamek potwierdza otwarcie”. (S1)
2. **[ESP32]** W tym momencie **zapala się LED na stole** — check-in. Puenta o świetle i no-show.
3. 10 sekund słowami: S2 — „gdyby nie zapłacił, po 15 minutach slot sam wraca do sprzedaży, a kod nigdy nie powstaje”.
4. **[panel szkoły]** 15 s: dyrektor dodaje blokadę → slot znika; próba nadpisania opłaconej rezerwacji → system nie pozwala.
5. **[panel MOSiR]** Centrum dowodzenia: prawdziwa mapa, KPI na żywo, klik w obiekt. Potem **Optymalizacja → Dopasowanie terminów**: 575 vs 534.
6. (opcjonalnie) Automatyzacja „Światło pod rezerwację” — pokazać, że zgaśnie 5 min po końcu, gdy obiekt będzie wolny.

---

# CZĘŚĆ E — STRUKTURA I FORMA SPEECHU

## Struktura 5 minut (wpisz czasy w nawiasach)
- **0:00–0:25 HOOK**: obraz — wtorek 19:00, zamknięty, ciemny Orlik przy szkole, a obok ludzie, którzy chcą zapłacić. Jedna liczba w złotówkach (szacunek). Teza: „Nie budujemy boisk. Zapełniamy te, które już są.”
- **0:25–0:55 PROBLEM I ROLE**: woźny, telefon, mail; szkoła boi się o bezpieczeństwo; MOSiR nie ma ludzi; gmina chce +50%. Po jednym zdaniu na rolę.
- **0:55–2:10 DEMO MIESZKAŃCA** (S1 + S2) + **zapalenie światła na ESP32**.
- **2:10–3:10 SZKOŁA I MOSiR**: pierwszeństwo szkoły w 15 s; panel MOSiR z prawdziwą mapą i KPI; „jeden dyspozytor, wiele obiektów, zero woźnych — model Tarnowskich Gór, który MOSiR sam wskazał”.
- **3:10–4:05 ALGORYTMY I PIENIĄDZE**: ranking „Polecany” + dopasowanie terminów (+41 osób), trzy strumienie pieniędzy (przychód z pustych godzin, etaty, prąd), skala 5 → 40 bez programisty, jedno zdanie o jakości (testy, bezpieczeństwo kodów).
- **4:05–5:00 WARTOŚĆ I NASTĘPNY KROK**: po zdaniu dla mieszkańca, szkoły, MOSiR, gminy. Następny krok: prawdziwe zamki TTLock + bramka płatności + kody cykliczne dla klubów + promocje w pustych godzinach. Konkretna prośba: „Dajcie nam Orlik na Husarskiej na miesiąc — pokażemy raport z prawdziwymi liczbami.” Ostatnie zdanie wraca do obrazu z hooka (ciemna brama → zapalone światło).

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
   - „Dwie osoby klikają ten sam slot?” → blokada zasobu w bazie, wygrywa jedna, test równoczesnych rezerwacji.
   - „Ktoś blokuje sloty i nie płaci?” → wygasa po 15 min sama, max 3 aktywne blokady na osobę, limity prób.
   - „Zamek bez internetu?” → polecenie ważne 15 s, brak potwierdzenia = brak sukcesu, plan B, alert; ewakuacja niezależna od aplikacji.
   - „5 obiektów kontra 40?” → obiekt to konfiguracja, nie kod; uczciwie: limit prób trzymamy w pamięci jednego serwera, przy kilku serwerach trzeba go przenieść do bazy.
   - „Skąd pewność, że nikt nie wejdzie na lekcję?” → lekcje są blokadą z pierwszeństwem, sloty w tym czasie nie istnieją; nawet ważny bilet nie otworzy drzwi; kod tylko na strefy rezerwacji.
   - RODO; „czemu nie gotowy Playtomic/BallSquad?” (nie mają modelu „szkoła ma pierwszeństwo, MOSiR operuje”, nie sterują zamkami i światłem w strefach szkoły, nie dają gminie raportu pilotażu; dane i zamki zostają u miasta); „ile kosztuje wdrożenie?” (kod gotowy; koszt to zamki, bramka płatności, hosting; ESP32 za kilkadziesiąt zł); „czego świadomie nie zrobiliście?” (bramka płatności, Google/Apple, kody cykliczne, domofon — woleliśmy dokończyć jeden przepływ od rezerwacji do zapalonego światła na prawdziwym sprzęcie).
4. **3 zdania, które jury ma zapamiętać** — każde z liczbą.
