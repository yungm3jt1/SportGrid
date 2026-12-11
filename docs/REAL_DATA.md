# Prawdziwe obiekty Lublina (OSM) i zdjęcia

Obok 5 fikcyjnych obiektów pilotażu (`pitch-01`, `pitch-02`, `hall-01`, `hall-02`, `pool-01`, dane syntetyczne z seeda)
aplikacja pokazuje **29 prawdziwych szkolnych obiektów sportowych w Lublinie** (9 basenów, 10 boisk/orlików, 10 hal i sal)
przy **24 szkołach**.

## Źródła i licencje

| Co | Źródło | Licencja | Wymagana atrybucja |
|---|---|---|---|
| Nazwy, współrzędne, adresy obiektów i szkół | OpenStreetMap (Overpass API, zrzut 2026-12-11) | ODbL 1.0 | „© Współtwórcy OpenStreetMap” z linkiem do https://www.openstreetmap.org/copyright (stała `OSM_ATTRIBUTION`) |
| Zdjęcia (15 plików, 7 obiektów) | Wikimedia Commons (metadane z API, miniatury hotlinkowane z `*.wikimedia.org`) | CC BY-SA 3.0 / 4.0 | Autor, licencja (link) i link do strony pliku — przy każdym zdjęciu (`FacilityPhoto.attribution`) |
| Godziny, ceny, strefy, zasoby | **wymyślone na potrzeby demo** (szablony w `scripts/import-real-facilities.ts`) | — | Etykieta „Godziny i ceny: dane demonstracyjne” (`Facility.origin.dataNote`) |

- Zdjęć z Google Maps/Places nie używamy: wymagają klucza API, a scraping łamie regulamin Google.
- Pochodna baza danych z OSM, jeśli udostępniana publicznie, pozostaje na ODbL (share-alike dotyczy danych, nie kodu).
- Szkoły nie oferują faktycznie rezerwacji przez tę aplikację — UI musi to jasno oznaczać.

## Pliki

- `prisma/data/lublin-real-facilities.json` — commitowany, deterministyczny fixture (szkoły, obiekty, zdjęcia).
- `scripts/build-real-fixture.ts` — jednorazowy konwerter wyników researchu (`candidates.json`, `photos.json`) do fixture.
  Decyzje kuracji są w tabeli `SCHOOLS` / `DROP` w tym pliku.
- `scripts/import-real-facilities.ts` — import (`npm run db:import-real`), eksportuje też `importReal()` dla testów.
- Migracja `prisma/migrations/20261211150000_real_facilities_photos` — wyłącznie addytywna
  (`Facility.source/osmRef/shortName/dataNote/addressVerified`, `School.osmRef`, tabela `FacilityPhoto`).

## Kuracja (decyzje)

- Pominięte: orlik „Etat” (`way/1550787217` — niepewne przypisanie do szkoły i brak adresu) oraz AQUA Lublin
  (`way/319495001` — basen miejski, nie szkolny).
- „Orlik przy SP nr 42” zostaje; jego `dataNote` mówi, że przypisanie do szkoły wynika z odległości (148 m, poza obrysem szkoły).
- Trzy obiekty bez adresu w OSM (basen SP 28, orlik XXIX LO, sala ZSChiPS): `addressLabel: "Lublin"`, `addressVerified: false`
  (UI: „Lublin · adres do potwierdzenia”). Nie używaliśmy geokodera.
- Zdjęcia tylko o statusie `trustworthy_facility`, `probable_facility`, `school_building_only`. Zdjęcia samego budynku
  szkoły mają podpis „Budynek szkoły (nie sam obiekt)” i są po zdjęciach obiektu.
- Żadna nazwa, nazwa krótka, adres ani nazwa szkoły nie zawiera „105” (test e2e „basen 105” oczekuje 1 wyniku).

## Uruchomienie

```bash
npm run db:import-real -- --dry-run    # pokazuje bazę i liczniki, wszystko w wycofanej transakcji
npm run db:import-real                 # import (domyślnie okna na [dziś−1, dziś+21])
npm run db:import-real -- --days=30    # dłuższy horyzont okien
```

Import jest **idempotentny i addytywny**:
- drugie uruchomienie raportuje 0 utworzonych i 0 zaktualizowanych (poza nowymi oknami, gdy horyzont przesunął się w czasie),
- nigdy nie zmienia ani nie usuwa pilota (`source = PILOT`), użytkowników, rezerwacji, urządzeń ani zdarzeń;
  przerywa, jeśli id/osmRef z fixture koliduje z wierszem pilota,
- okna MOSiR (`OPERATOR`, „Okno MOSiR (dane demonstracyjne)”) i lekcje (`SCHOOL`, dni robocze 07:30–15:00) — tylko brakujące,
  liczone od daty zegara serwera (`DEMO_CLOCK_START` jest honorowany),
- zdjęcia zewnętrzne: aktualizowane po `(facilityId, externalKey)`, **`hidden` (decyzja zarządcy) jest zachowywane**,
  usuwane są tylko zewnętrzne, których nie ma już w fixture; **zdjęć zarządcy (OWNER) import nie dotyka**,
- `createdAt` nowych obiektów/zasobów/okien jest nie wcześniejszy niż chwila zrzutu benchmarku, więc
  `GET /api/v1/optimizer/benchmark` daje identyczny wynik przed i po imporcie.

## Uwaga: seed czyści prawdziwe dane

`npm run db:seed` / `npm run demo:reset` robią `TRUNCATE … CASCADE` na `Facility` i `School` — usuwają też obiekty OSM
i **wszystkie zdjęcia, łącznie z wgranymi przez zarządców**. Po każdym reseedzie uruchom ponownie:

```bash
npm run db:import-real
```

Zdjęcia zarządców po reseedzie są tracone — to akceptowalne dla demo.

## Zdjęcia zarządcy (API)

- `GET /api/v1/facilities/:id/photos` — publiczne; `?all=1` (z ukrytymi) tylko dla zarządcy.
- `POST /api/v1/facilities/:id/photos` (multipart `file`, `alt`, `caption?`) — OPERATOR (każdy obiekt) lub SCHOOL (obiekty
  swojej szkoły). JPEG/PNG/WEBP rozpoznawane po magic bytes, ≤ 5 MB, boki 200–8000 px, maks. 12 zdjęć na obiekt.
  Z JPEG usuwane są segmenty APP1 (EXIF/XMP, w tym GPS), APP13 i COM, z PNG — chunki tekstowe i eXIf,
  z WEBP — chunki EXIF i XMP (z wyzerowaniem flag VP8X).
- `PATCH/DELETE /api/v1/facilities/:id/photos/:photoId`, `POST …/photos/order`, `POST …/photos/revert` — zarządca.
- `GET …/photos/:photoId/raw` — plik zarządcy, `Cache-Control: immutable`, `ETag` (304), CSP `sandbox`, `nosniff`.
- Kolejność: zdjęcia zarządcy zawsze przed zewnętrznymi; okładka (`Facility.cover`) = pierwsze widoczne.
