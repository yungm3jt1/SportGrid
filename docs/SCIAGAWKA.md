# SPORTGRID — ściągawka na prezentację i pytania jury

> Przeczytaj to raz od góry do dołu (10 minut). Wszystko, co tu jest, **naprawdę działa w kodzie**, chyba że jest oznaczone jako **[DEMO]** albo **[NIE MA]**.

---

## 1. O co chodzi w jednym zdaniu

Szkolne baseny, sale i Orliki po 15:00 stoją puste. **SPORTGRID pozwala MOSiR sprzedawać te godziny mieszkańcom z telefonu i wpuszczać ich bez woźnego** — szkoła ma pierwszeństwo, MOSiR obsługuje wszystko z jednego panelu.

## 1a. SERCE PROJEKTU — algorytm równoważenia (tego się naucz najlepiej)

**Problem to nie brak obiektów, tylko źle rozłożony ruch.** Dowód z researchu: w 2025 r. **Aqua Lublin +22% wejść, a Strefa H2O — w tym samym budynku — −13%**, Słoneczny Wrotków −40% (Jawny Lublin). Rzecznik MOSiR: w godzinach niskiego obłożenia „koszty są takie same, a przychody minimalne”.

**Równoważymy na dwóch osiach:**
1. **W przestrzeni — ranking „Polecany” (aplikacja mieszkańca).** Wynik obiektu = 70% *o ile jest luźniejszy od średniej* + 30% *jak blisko*. Pusty obiekt blisko domu idzie na górę. Każdy taki wybór = godzina sprzedana tam, gdzie inaczej przepadłaby za darmo.
2. **W czasie — dopasowanie terminów (panel MOSiR → Optymalizacja → Dopasowanie terminów).** Bierze wszystkie zgłoszenia grup naraz, elastyczne przesuwa do pustych okien, sztywne zostawia, szanuje lekcje, ratowników, pojemność. Dowodzi, że wybrał najlepszy układ dla każdego dnia, i tłumaczy każdą decyzję. **575 vs 534 osób = +41 (~+8%) z tych samych obiektów** (dane testowe).
3. **Następny krok (jeszcze nie w kodzie): ceny poza szczytem** sterowane tym samym obłożeniem, w korytarzu zatwierdzonym przez zarząd. Research: podwyżka „na płasko” o 30% = 10% klientów mniej; lepiej różnicować ceny w czasie.

**Liczby do pieniędzy:** +1% przychodu Aqua Lublin z godzin poza szczytem ≈ **10,7 tys. zł/mies.** (szacunek z 9,6 mln zł za I–IX 2025). Światło to tylko dowód sprzętu — Orlik świeci za ok. 2,4–4 zł/h.

**Uwaga na pytanie „Orliki nie są MOSiR-u”:** zgadza się — 13 Orlików i 80 sal szkolnych prowadzi Wydział Sportu UM. System jest dla miasta i MOSiR jako operatora pilotażu, a ten sam algorytm równoważy też duże obiekty MOSiR (Aqua Lublin ↔ Strefa H2O).

## 2. Kto jest kim (role)

| Rola | Za co odpowiada | Co widzi w systemie |
|---|---|---|
| **Szkoła (dyrektor)** | Właściciel obiektu. Lekcje mają pierwszeństwo. | Panel `/school`: swój harmonogram, dodaje blokady (lekcje, remont, dzień otwarty), zdjęcia obiektu, raport. Nie widzi danych osobowych klientów — tylko „zajęte, 8 osób”. |
| **MOSiR (dyspozytor)** | Operator po godzinach: sprzedaż, dostęp, urządzenia, awarie. | Panel `/operator`: mapa obiektów, rezerwacje, urządzenia, alerty, automatyzacje, algorytm dopasowania, raport. |
| **Mieszkaniec** | Chce zagrać. | Aplikacja `/app` na telefonie: mapa → wolny termin → płatność → bilet → otwiera furtkę. |
| **Gmina** | Płaci za pilotaż, patrzy na wskaźniki. | Raport pilotażu (w panelu MOSiR: Finanse → Raport pilotażu). Osobny panel gminy istnieje w kodzie, ale go nie pokazujemy. |

## 3. Jak to działa — krok po kroku (to pokazujecie w demo)

1. **Mieszkaniec otwiera aplikację** → mapa z prawdziwymi szkolnymi obiektami Lublina (dane z OpenStreetMap).
2. **Ranking „Polecany”** — aplikacja pokazuje najpierw obiekt, który jest **luźniejszy niż średnio i blisko**. Wzór: 70% wagi = jak bardzo obiekt jest pusty, 30% = jak blisko. Cel: ludzie idą tam, gdzie infrastruktura stoi pusta.
3. **Wybiera godzinę** → slot jest **blokowany na 15 minut** (licznik). Nikt inny go w tym czasie nie kupi.
4. **Płaci** (BLIK/karta — mock, czyli udawana bramka; prawdziwą PayU/P24 podpina się jako adapter).
   - **Nie zapłaci w 15 minut → rezerwacja „wygasła”, slot wraca do sprzedaży, kod nigdy nie powstaje** (scenariusz S2).
5. **Dostaje bilet z kodem i QR.** Kod działa **tylko w godzinach rezerwacji** (od 15 min przed do 15 min po) i **tylko dla stref tej rezerwacji** (wejście → szatnia → sala, nie reszta szkoły).
6. **Klika „Otwórz”** → serwer wysyła polecenie do zamka → **sukces dopiero, gdy zamek potwierdzi**. Jak zamek nie odpowie w 15 s — „nie udało się”, plan B, alert u dyspozytora. **Nigdy nie udajemy, że się otworzyło.**
7. **Check-in = pierwsze otwarcie** → światło zapala się samo, 5 min po końcu (gdy obiekt wolny) gaśnie. Pokazujcie to 10 s jako dowód, że system steruje prawdziwym sprzętem — **nie jako główną atrakcję**.

## 4. Panel MOSiR — co jest czym (żeby się nie zgubić)

**Pokazujcie tylko te ekrany:**

| Ekran (menu po lewej) | Co tam jest | Prawdziwe? |
|---|---|---|
| **Centrum dowodzenia** (góra) | KPI z systemu: obiekty, rezerwacje dziś, urządzenia online, zdarzenia krytyczne, wykorzystanie okien, przychód 30 dni. **Prawdziwa mapa** — kliknij punkt → szczegóły obiektu, rezerwacje dziś, urządzenia. | ✅ dane z bazy |
| **Optymalizacja → Dopasowanie terminów** (`/operator/allocation`) | **Algorytm**: rozkłada zgłoszenia grup na wolne sloty. Wynik: **575 vs 534 osób** obsłużonych względem „kto pierwszy, ten lepszy” — ta sama infrastruktura, +41 osób. | ✅ algorytm liczy na żywo (dane testowe) |
| **Obłożenie → Harmonogram zbiorczy** | Kalendarz: fioletowe = lekcje szkoły (pierwszeństwo), białe = rezerwacje, zielone tło = okno MOSiR do sprzedaży. | ✅ |
| **Urządzenia** → kliknij ESP32 | Przyciski „Włącz/Wyłącz” światło, „Aktywuj serwo” (zamek). Na dole **Automatyzacje** → „Dodaj” → wyzwalacz **„Pod rezerwację”**. | ✅ prawdziwy sprzęt |
| **Finanse → Raport pilotażu** | Raport dla gminy: wykorzystanie, rezerwacje, uczestnicy, niezaspokojony popyt. | ✅ |

**Nie wchodźcie w głąb (to makieta przyszłości):** sekcja „Energia, finanse i duże obiekty MOSiR” na dole Centrum (domyślnie zwinięta), Rekomendacje oszczędności, Finanse/ROI, Awarie, Przeglądy, Integracje (BACnet/Modbus), Użytkownicy. To **[DEMO]** — pokazuje kierunek: jeden panel dla całej infrastruktury MOSiR (pływalnie, lodowisko). Jeśli zapytają: *„To model docelowy na danych demonstracyjnych; podłączone naprawdę są rezerwacje, zamki i ESP32.”*

## 5. Dlaczego MOSiR na tym zarobi (argumenty biznesowe)

1. **Przychód z pustych godzin.** Godziny po 15:00 są już opłacone (budynek, ogrzewanie) i nic nie zarabiają. Szacunek: 1 Orlik × 4 dodatkowe godziny dziennie × 250 dni × ~80 zł ≈ **80 tys. zł rocznie z jednego boiska**. *(to nasz szacunek — mówcie „szacunek”)*
2. **Mniej etatów.** Wzór, który wskazał sam MOSiR — Tarnowskie Góry: zdalne centrum zamiast pracownika na obiekcie, **3 etaty zamiast 12, ok. 720 tys. zł rocznie oszczędności** (liczba z dokumentu MOSiR). Nasz panel + zamki to dokładnie to narzędzie.
3. **Prąd tylko za opłacony czas.** Światło zapala się przy wejściu, gaśnie po rezerwacji. No-show nie pali prądu.
4. **Lepsze wykorzystanie bez inwestycji.** Algorytm obsłużył o 41 osób więcej (+8%) z tych samych obiektów. Ranking „Polecany” kieruje ludzi do pustych obiektów.
5. **Zero no-show na blokadach.** Nieopłacone sloty wracają do sprzedaży po 15 min.
6. **Skalowanie bez programisty.** Nowy obiekt dodaje się kreatorem w panelu (szkoła → obiekt → godziny → zamek → aktywuj). Z 5 obiektów na 40 tą samą ścieżką.
7. **Gmina dostaje KPI** (+50% popołudni — cel pilotażu) w raporcie, bez Excela.
8. **Gwarancje i przeglądy — mamy twarde źródło.** **NIK (raport P/20/068)** ustalił, że MOSiR nie korzystał z 60-miesięcznej gwarancji wykonawcy Aqua Lublin obejmującej przeglądy i zlecał serwis firmom zewnętrznym: **441,8 tys. zł w latach 2016–2019** (90,9 tys. zł w 2016, 194,8 tys. zł w 2019). Nasz ekran „Przeglądy i gwarancje” pokazuje mechanizm, który temu zapobiega (dziś na danych demo). Mów z szacunkiem: „nie wytykamy — przy wielu obiektach nikt nie upilnuje terminów w segregatorze, system tak”.

### Twarde liczby o MOSiR z researchu (źródła publiczne)
| Fakt | Liczba | Źródło |
|---|---|---|
| Serwis Aqua Lublin opłacony mimo gwarancji | 441,8 tys. zł (2016–2019) | NIK P/20/068 |
| Prąd | ok. 8,6 mln zł/rok (2023; w 2019: 3,5 mln); plan 2026: 8 mln zł | Jawny Lublin; plan zamówień MOSiR 2026 |
| Strata netto spółki | 5,6 mln zł (2024) | Jawny Lublin 8.07.2025 |
| Dopłata miasta | 28,5 mln zł (2024); umowa 377 mln zł do 2033 | Jawny Lublin 2025 |
| Zatrudnienie | 222 osoby, 14,6 mln zł wynagrodzeń (2023) | Jawny Lublin 29.11.2023 |
| NIK zaleca kwartalną ocenę wykorzystania obiektów sportowych | — | NIK P/22/017 |

**Uwaga:** samo światło na jednym Orliku to mała kwota (ok. 150–240 zł/mies. wg researchu). Światło = dowód, że automatyka działa. Duże pieniądze to puste godziny, etaty, gwarancje i energia całej sieci.

## 6. Scenariusze z wyzwania — co mamy

| | Scenariusz | Status |
|---|---|---|
| S1 | Godzina na Orliku: rezerwacja, płatność, kod | ✅ działa end-to-end |
| S2 | Porzucona płatność 15 min | ✅ |
| S3 | Szkoła zmienia plan | ◐ slot znika; kolizja z opłaconą rezerwacją → system **nie pozwala** i pokazuje listę (brak automatycznego przeniesienia) |
| S4 | Klub na semestr, kod cykliczny | ❌ [NIE MA] — następny krok |
| S5 | Check-in ze zdjęciem usterki | ◐ check-in jest (zapala światło), zdjęcia usterki [NIE MA] |
| S6 | 5 błędnych prób kodu → alert | ◐ limit prób i log odmów; alert po 5 próbach [NIE MA] |
| S7 | Bateria 18%, zdalne otwarcie | ✅ alert < 20%, operator otwiera zdalnie; kod serwisowy [NIE MA] |
| S8 | Światło gaśnie 5 min po rezerwacji | ✅ na prawdziwym ESP32; domofon [NIE MA] |
| S9 | Raport pilotażu dla gminy | ✅ |

## 7. Pytania jury — gotowe odpowiedzi

**„Co napisało AI i jak to sprawdziliście?”**
Pisaliśmy z AI w podziale na role (frontend, backend, algorytm) ze wspólnym kontraktem typów — jak frontend i backend się rozjadą, kod się nie skompiluje. Sprawdzaliśmy testami na prawdziwej bazie (193 testy backendu, 64 end-to-end w przeglądarce) i porównaniem algorytmu z przeszukaniem wszystkich możliwości.

**„Gdzie AI się myliło?”**
Generator danych dał basenowi rezerwacje 60 min, choć basen sprzedaje tylko 45 — wyszło, bo algorytm nie mógł ich przydzielić. Były rekordy „z przyszłości” — złapał je test. AI zawyżyło wynik algorytmu (+3000 zamiast prawdziwych +2460 osobominut) — poprawiliśmy definicję.

**„Dwie osoby klikają ten sam slot?”**
Baza blokuje wiersz obiektu na czas zapisu — jedna osoba wygrywa, druga dostaje „termin zajęty”. Mamy test równoczesnych rezerwacji.

**„Ktoś blokuje sloty i nie płaci?”**
Blokada wygasa sama po 15 minutach, max 3 aktywne blokady na osobę, limity prób.

**„Zamek bez internetu?”**
Polecenie ważne 15 sekund; brak potwierdzenia = brak sukcesu, plan B, alert dyspozytora. Ewakuacja nigdy nie zależy od aplikacji.

**„5 obiektów kontra 40?”**
Obiekt to konfiguracja, nie kod. Uczciwie: limit prób trzymamy w pamięci jednego serwera — przy kilku serwerach trzeba go przenieść do bazy.

**„A szkoła? Skąd pewność, że nikt nie wejdzie na lekcję?”**
Lekcje są blokadą z pierwszeństwem — sloty w tym czasie w ogóle nie istnieją do sprzedaży. Nawet ważny bilet nie otworzy drzwi, jeśli szkoła zablokowała ten czas. Kod otwiera tylko strefy rezerwacji.

**„RODO?”**
Szkoła i gmina widzą dane zanonimizowane. Kody biletów są szyfrowane (AES-256), nigdy w logach. Nie trzymamy danych kart. Zdjęcia bez metadanych GPS.

**„Czemu nie gotowy system (Playtomic, BallSquad)?”**
One nie mają modelu „szkoła ma pierwszeństwo, MOSiR operuje”, nie sterują zamkami i światłem w strefach szkoły i nie dają gminie raportu pilotażu. Dane i zamki zostają u miasta.

**„Ile kosztuje wdrożenie?”**
Kod jest gotowy. Koszt to zamki (np. TTLock, rekomendowany w dokumentacji MOSiR), bramka płatności i hosting. Tam, gdzie nie ma automatyki, sterownik ESP32 kosztuje kilkadziesiąt złotych.

**„Skąd macie liczby o MOSiR?”**
Z publicznych źródeł: raport NIK P/20/068 (gwarancja Aqua Lublin), plan zamówień MOSiR na 2026, artykuły Jawnego Lublina o finansach spółki. Plik z linkami: „Centrum zarządzania MOSiR Lublin.md”.

**„Czego świadomie nie zrobiliście?”**
Prawdziwej bramki płatności, logowania Google/Apple, kodów cyklicznych dla klubów, domofonu. Woleliśmy dokończyć jeden przepływ od rezerwacji do zapalonego światła na prawdziwym sprzęcie niż mieć sześć niedokończonych ekranów.

## 8. Konta do demo

| Konto | Do czego |
|---|---|
| Anna K. (`res-001`) | mieszkaniec — rezerwacja, płatność, bilet, otwarcie |
| Dyrekcja SP 104 (`school-04-admin`) | szkoła — harmonogram, blokada, konflikt |
| Dyspozytor MOSiR (`operator-01`) | panel MOSiR — mapa, algorytm, ESP32 |

Płatność odrzucona: BLIK `000000`. Każdy inny kod = sukces.
