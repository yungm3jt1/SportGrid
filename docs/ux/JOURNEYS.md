# SPORTGRID — mapa ścieżek użytkowników (v3, do akceptacji)

Dokument produktowy Agenta 1. Opisuje **ścieżki od pierwszego kontaktu do celu** dla czterech ról, a nie pojedyncze ekrany.
Wszystko opiera się na istniejącym API v1/v0.3 — bez nowego backendu. Luki w API są wypisane na końcu.

---

## 0. Architektura informacji (zmiana względem v2)

| Było | Jest | Dlaczego |
|---|---|---|
| `/` = wybór konta demo, wszystko za logowaniem | `/` = **publiczne odkrywanie** (bez logowania) | Mieszkaniec ma zacząć szukać od razu. Logowanie dopiero, gdy rezerwuje. |
| `/app`, `/app/facility/:id`, `/app/bookings/:id` | `/`, `/obiekty/:id`, `/rezerwacja`, `/moje`, `/moje/:id` | Krótkie, czytelne adresy; stare adresy przekierowują. |
| Rezerwacja w arkuszu → przeskok do „Moje rezerwacje” | **Jeden lejek** `/rezerwacja` z postępem: Termin → Logowanie (gdy trzeba) → Płatność → Gotowe | Kontekst (obiekt, zasób, termin, osoby) w adresie — przetrwa logowanie i odświeżenie. |
| Bilet ukryty w menu | **Aktywna rezerwacja w nagłówku** („Dziś 18:30 · SP 104 — Bilet”) | Użytkownik stojący przed wejściem nie szuka biletu w menu. |
| Logowanie personelu na `/` | `/logowanie` (konta demo wg ról) | Personel ma osobne wejście; mieszkaniec nie widzi paneli. |

Role personelu zachowują osobne przestrzenie robocze — **ale nie ten sam „dashboard”**: dyrektor dostaje kalendarz, operator — operacje sieci, gmina — mapę decyzji (sekcje 2–4).

---

## 1. Mieszkaniec — od „chcę pograć” do wejścia na obiekt

| Etap | Intencja | Co widzi / potrzebuje | Następna akcja | Stany pośrednie i błędy |
|---|---|---|---|---|
| **Wejście** `/` | „Gdzie mogę pograć?” | Jednozdaniowe wyjaśnienie + od razu wyszukiwarka i mapa z cenami i wolnymi terminami | wybór sportu / dnia / godzin / liczby osób | skeleton listy, mapa offline → lista działa |
| **Personalizacja (opcjonalna)** | „Pokaż to, co mnie dotyczy” | 4 pytania: sporty, okolica, sam / z grupą, dostępność. Pomiń zawsze widoczne | wyniki się przestawiają | zapis tylko w przeglądarce; lokalizacja wyłącznie po zgodzie |
| **Dopasowanie** | „Kiedy i gdzie najlepiej?” | „Najlepiej pasuje” — 3 terminy z uzasadnieniem (Twój sport · w Twoich godzinach · 1,4 km · 12 zł/os.) + pełna lista + mapa zsynchronizowana | wybór terminu albo obiektu | **brak dopasowań**: dlaczego (np. „basen tylko na Południu, w czwartek zajęty”) + najbliższe wolne dni + inne obiekty z tym sportem |
| **Obiekt** `/obiekty/:id` | „Czy to dla mnie?” | zdjęcie, gdzie (mapa), co można zarezerwować — **różne dla trybu**: boisko „na wyłączność” vs tor basenu „na miejsca”, cena, udogodnienia, dostępność, zasady szkoły, jak wejść | wybór dnia i godziny → podsumowanie przypięte | termin zajęty w międzyczasie → odśwież siatkę + komunikat |
| **Rezerwacja** `/rezerwacja?…` | „Zarezerwuj to” | podsumowanie: co, kiedy, gdzie, ile osób, cena łączna, zasady anulowania | „Zarezerwuj” | **niezalogowany**: logowanie w lejku, kontekst zachowany; **409**: ktoś był szybszy → 3 najbliższe alternatywy |
| **Płatność** | „Zapłać” | 15 min blokady (zegar serwera), kwota, płatność próbna | „Zapłać” | odrzucona → termin dalej zablokowany, „Spróbuj ponownie”; **410** → „Blokada wygasła” + powrót do obiektu z tym samym dniem |
| **Gotowe** | „Czy na pewno mam?” | potwierdzenie transakcji: co/kiedy/gdzie, jak dojechać, którędy wejść, do kiedy można anulować | „Zobacz bilet” / „Dodaj kolejną” | — |
| **Przed wejściem** | „Jak tam trafić?” | w nagłówku pigułka z najbliższą rezerwacją; bilet: adres, link do mapy, wejście | „Otwórz bilet” | — |
| **Przy drzwiach** `/moje/:id` | „Wpuść mnie” | bilet jak karta pokładowa: wejście, ważność, QR (kod do odczytu przez obsługę), kod tekstowy, duży przycisk **Otwórz wejście** | klik → stan polecenia | Łączenie → Czekam na urządzenie → **Polecenie wykonane** (+ „drzwi otwarte” tylko z czujnika) / odmowa (zła strefa, poza czasem) / urządzenie niedostępne → plan B |
| **Po zajęciach** | „Co dalej?” | „Zakończona” + „Zarezerwuj ponownie (ten sam obiekt, ten sam dzień tygodnia)” | nowa rezerwacja | — |

## 2. Dyrektor szkoły — udostępnić bez zakłócania lekcji (propozycja do akceptacji)

Cel: **„Co dziś się dzieje i które godziny mogę oddać mieszkańcom?”** — bez słów „zasób”, „blok”, „TTL”.

1. **Dziś w mojej szkole** — oś dnia: lekcje (szkoła), okna dla mieszkańców, rezerwacje (zanonimizowane), sprawy do uwagi (np. rezerwacja koliduje z planowanym wydarzeniem).
2. **Tydzień** — kalendarz tygodniowy: zaznaczenie przeciągnięciem → panel „Co chcesz zrobić z tym czasem?”: *Zajęcia szkoły (pierwszeństwo)* / *Udostępnij mieszkańcom* (wymaga zgody MOSiR — dziś API pozwala szkole tylko na blokady szkolne i serwis).
3. **Powtarzanie** — „co tydzień do końca semestru” (podgląd liczby terminów).
4. **Podgląd zmian** — „Mieszkańcy stracą 3 wolne terminy; 1 rezerwacja koliduje: wt. 18:30, 8 os.”.
5. **Konflikt** → wyjaśnienie, kogo dotyczy, i dwie drogi: zmień godziny / poproś MOSiR o przeniesienie rezerwacji (osobny proces z powiadomieniem).
6. **Opublikuj** → potwierdzenie + zmiana od razu widoczna w kalendarzu.

Onboarding szkoły (pierwsze logowanie): Twoje obiekty → stałe godziny lekcji → zajęcia chronione (SKS, zawody) → podgląd tygodnia → gotowe.

## 3. Operator MOSiR — dodanie nowego obiektu (propozycja do akceptacji)

Lejek z postępem, domyślne wartości z szablonu, walidacja na bieżąco, **zapis etapami przez istniejące endpointy `/admin/*`** (bez udawanych zapisów):

1. Instytucja — wybór szkoły lub nowa (`POST /admin/schools`).
2. Szablon — Orlik / sala / basen / kort / fitness / własny.
3. Podstawy i lokalizacja — nazwa, adres, **pinezka na mapie** (współrzędne).
4. Strefy rezerwacji — wizualnie: „całe boisko”, „sala główna + mała”, „tory 1–3” (podział przestrzeni).
5. Zasady — tryb (na wyłączność / na miejsca), pojemność, długość terminu, przerwa, cena.
6. Godziny i okresy chronione — tydzień jako siatka, przeciąganie.
7. Nadzór — ratownik / instruktor (terminy tylko w dyżurze).
8. Wejścia — które drzwi otwiera bilet.
9. Urządzenia — zamek wirtualny / ESP32 (token jednorazowy) / obsługa ręczna.
10. **Podgląd oczami mieszkańca** — karta obiektu i siatka terminów na najbliższy tydzień (z danych, które powstaną).
11. Ostrzeżenia — np. „brak urządzenia na wejściu — mieszkańcy pokażą kod obsłudze”.
12. Publikacja — aktywacja (`PATCH status=ACTIVE`).
13. **Obiekt na mapie sieci** — przejście do przeglądu z wyróżnionym nowym obiektem.

## 4. Operator MOSiR — dzień pracy i dopasowanie terminów

„Co wymaga uwagi?” → mapa sieci + lista spraw z akcją → szczegóły obiektu w panelu → dyspozytornia (urządzenia, zdarzenia) → **dopasowanie**: popyt bez terminu → zakres (dni, obiekty) → uruchom → FIFO vs algorytm na wspólnej osi → co się zmieniło i dlaczego (ograniczenia twarde osobno od konfliktów) → rekomendacja **nie jest rezerwacją** — zatwierdzenie przez zwykłą rezerwację z ponowną kontrolą.

## 5. Gmina — decyzje o infrastrukturze

Mapa dzielnic: niezaspokojony popyt vs wolna pojemność obiektów → „gdzie dodatkowe godziny pomogą najbardziej” (z raportu i benchmarku) → ilu mieszkańców obsłużono więcej dzięki alokacji (wynik benchmarku, oznaczony jako symulacja na danych syntetycznych).

---

## Luki w API (do Agenta 2) — nie udajemy ich w UI

| Potrzeba | Stan | Co robi UI do czasu dodania |
|---|---|---|
| Mieszkaniec zgłasza zapotrzebowanie, gdy brak terminu | brak endpointu (tylko `GET /optimizer/requests` dla operatora) | pokazuje przyczyny i realne alternatywy, bez przycisku „Zgłoś” |
| Zgłoszenie problemu po zajęciach | brak endpointu | „Zarezerwuj ponownie”; kontakt z dyspozytorem jako tekst |
| Szkoła udostępnia nowe godziny mieszkańcom | `POST /schedule/blocks` z `OPERATOR` tylko dla operatora | przepływ „poproś MOSiR” (do decyzji) |
| Lista urządzeń obiektu dla niezalogowanych | wymaga sesji | strona obiektu opisuje wejście na podstawie stref |
