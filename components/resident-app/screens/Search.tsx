"use client";

import { useMemo } from "react";
import { SPORT_LABEL, plural, userMessage } from "@/lib/client";
import { useResident } from "../state/store";
import {
  ACTIVITIES,
  SEARCH_HOURS,
  bothModes,
  hasQuery,
  normText,
  searchCta,
} from "../state/selectors";
import type { Activity, Mode } from "../state/types";
import type { FacilityView } from "../data/useResidentData";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { ListRow } from "../ui/Rows";
import { Segmented } from "../ui/Segmented";
import { Stepper } from "../ui/Stepper";
import { SheetFooter } from "../sheet/SheetFooter";
import { CTA_BLOCK, CTA_H_CSS } from "./Results";

// Ekran wyszukiwania w wysokim arkuszu (724 px). Pole tekstowe NIE jest tutaj — żyje w TopBar
// (pasek nad arkuszem) i pisze do state.query. Ten ekran tylko reaguje na zapytanie:
//   - wpisany tekst  → lista podpowiedzi (obiekty) albo komunikat „nie znaleźliśmy”,
//   - puste pole     → formularz filtrów (aktywność, tryb, dzień, godzina, osoby) + CTA.
// Filtry trafiają prosto do store'u (jedno źródło prawdy), więc wyniki, karta obiektu
// i zamówienie widzą dokładnie to, co użytkownik tu ustawił.

const MODE_OPTIONS: readonly { value: Mode; label: string }[] = [
  { value: "ticket", label: "Bilet wstępu" },
  { value: "excl", label: "Na wyłączność" },
];

/**
 * Kod dyscypliny z API → aktywność z wyszukiwarki. Dzięki temu "piłka" znajdzie też boisko,
 * które w API ma tylko FUTSAL (SPORT_LABEL dałby wtedy samo "Futsal").
 */
const SPORT_ACTIVITY: Record<string, Activity> = {
  SWIMMING: "swim",
  FOOTBALL: "foot",
  FUTSAL: "foot",
  BASKETBALL: "bask",
  VOLLEYBALL: "voll",
  TENNIS: "tenn",
};

const ACTIVITY_LABEL = new Map(ACTIVITIES.map((a) => [a.id, a.label]));

/**
 * Tekst, w którym szukamy dla jednego obiektu (już znormalizowany).
 * Prototyp przeszukiwał tylko krótką nazwę i adres, choć placeholder obiecuje "obiektu lub sportu" —
 * POPRAWKA: dokładamy pełne nazwy z API (obiekt, szkoła, skrót szkoły) i dyscypliny
 * (etykiety z API + nazwy aktywności z wyszukiwarki), więc "pływanie" czy "koszykówka" też działają.
 */
function haystackOf(fv: FacilityView): string {
  const codes = fv.facility.resources.flatMap((r) => r.sports);
  const sportWords = codes.flatMap((c) => {
    const act = SPORT_ACTIVITY[c];
    return [SPORT_LABEL[c] ?? "", act ? (ACTIVITY_LABEL.get(act) ?? "") : ""];
  });
  return normText(
    [
      fv.name,
      fv.addr,
      fv.facility.name,
      fv.school?.name ?? "",
      fv.school?.shortName ?? "",
      ...fv.content.sports,
      ...sportWords,
    ].join(" "),
  );
}

/**
 * Dopasowanie po słowach: każde słowo zapytania musi wystąpić gdziekolwiek w opisie obiektu.
 * Prototyp szukał całego ciągu naraz, więc "basen 105" nic nie zwracało (nazwa to "Basen ZS 105").
 * Normalizacja (małe litery, bez ogonków, ł → l) jest ta sama co w prototypie: normText z selektorów.
 */
function matchFacilities(query: string, facilities: FacilityView[]) {
  const words = normText(query.trim()).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return facilities
    .filter((fv) => {
      const hay = haystackOf(fv);
      return words.every((w) => hay.includes(w));
    })
    .map((fv) => ({ id: fv.id, name: fv.name, meta: `${fv.addr} · ${fv.distLabel}` }));
}

export function Search() {
  const { state, actions, data } = useResident();
  const f = state.filters;
  const typing = hasQuery(state);

  // Liczymy tylko gdy jest zapytanie; useMemo, bo haystack składa kilka napisów na obiekt przy każdym znaku.
  const matches = useMemo(
    () => (typing ? matchFacilities(state.query, data.facilities) : []),
    [typing, state.query, data.facilities],
  );

  // Treść dla czytnika ekranu: lista podpowiedzi zmienia się przy każdym znaku, więc ogłaszamy liczbę wyników.
  // Region jest zamontowany zawsze (pusty bez zapytania) — czytniki ogłaszają tylko zmiany istniejącego regionu.
  const announce =
    typing && data.status === "ready"
      ? matches.length === 0
        ? "Nie znaleźliśmy takiego obiektu."
        : `Znaleziono ${plural(matches.length, "obiekt", "obiekty", "obiektów")}.`
      : "";

  return (
    <div className="absolute inset-[18px_0_0_0] flex flex-col animate-[sg-fade_300ms_ease]">
      <p role="status" aria-live="polite" className="sr-only">
        {announce}
      </p>
      {typing ? (
        // pb = zasłonięcie przez klawiaturę (--sg-kb z powłoki PWA): ostatnie podpowiedzi da się przewinąć nad nią.
        <div className="flex grow flex-col overflow-y-auto px-[16px] pb-[var(--sg-kb,0px)] pt-[4px] animate-[sg-fade_220ms_ease]">
          {matches.map((x) => (
            <ListRow
              key={x.id}
              title={x.name}
              meta={x.meta}
              chevron
              onClick={() => {
                // Jak w prototypie: czyścimy pole przed otwarciem, żeby powrót z obiektu
                // nie wracał do starej listy podpowiedzi.
                actions.setQuery("");
                actions.openFacility(x.id, "home");
              }}
            />
          ))}
          {/* Komunikat „nie znaleźliśmy” tylko gdy katalog naprawdę jest wczytany —
              inaczej przy wolnym API użytkownik zobaczyłby fałszywe „brak wyników”. */}
          {data.status === "ready" && matches.length === 0 && (
            <p className="mb-0 mt-[20px] text-[15px] leading-[1.5] text-sg-text-2">
              Nie znaleźliśmy takiego obiektu. Sprawdź pisownię albo wyczyść pole i wybierz aktywność.
            </p>
          )}
          {data.status === "error" && (
            <div className="mt-[20px] flex flex-col items-start gap-[8px]">
              <p role="alert" className="m-0 text-[15px] leading-[1.5] text-sg-error">
                {userMessage(data.error)}
              </p>
              <Button variant="text" onClick={() => data.retry()}>
                Spróbuj ponownie
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="absolute inset-0 flex flex-col">
          <div className="flex grow flex-col gap-[24px] overflow-y-auto px-[16px] pt-[8px]">
            <section className="flex flex-col gap-[10px]">
              <h2 className="m-0 text-[13px] font-[500] text-sg-text-2">Aktywność</h2>
              <div className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-[8px]">
                {ACTIVITIES.map((a) => (
                  <Chip key={a.id} size={52} on={f.activity === a.id} onClick={() => actions.pickActivity(a.id)}>
                    {a.label}
                  </Chip>
                ))}
              </div>
            </section>

            {/* Bilet / wyłączność ma sens tylko na basenie — sale i boiska wynajmuje się zawsze w całości. */}
            {bothModes(f) && (
              <Segmented options={MODE_OPTIONS} value={f.mode} onChange={actions.pickMode} ariaLabel="Rodzaj rezerwacji" />
            )}

            <section className="flex flex-col gap-[10px]">
              <h2 className="m-0 text-[13px] font-[500] text-sg-text-2">Kiedy</h2>
              {/* Dni liczone z zegara serwera w strefie Warszawy (data.days), nie z zegara telefonu. */}
              <div role="group" aria-label="Dzień" className="flex gap-[8px]">
                {data.days.map((d) => (
                  <Chip
                    key={d.ymd}
                    fill
                    on={f.dayIndex === d.index}
                    onClick={() => actions.pickDay(d.index)}
                    className="whitespace-nowrap"
                  >
                    {d.chip}
                  </Chip>
                ))}
              </div>
              <div role="group" aria-label="Godzina" className="flex gap-[8px]">
                {SEARCH_HOURS.map((h) => (
                  <Chip key={h} fill on={f.hour === h} onClick={() => actions.setFilters({ hour: h })}>
                    {`${h}:00`}
                  </Chip>
                ))}
              </div>
            </section>

            <section className="flex items-center justify-between">
              <h2 className="m-0 text-[16px] font-[600]">Liczba osób</h2>
              {/* 1..30 jak w prototypie; limit konkretnego obiektu egzekwuje dopiero openFacility. */}
              <Stepper value={f.party} min={1} max={30} onChange={(n) => actions.setFilters({ party: n })} />
            </section>
          </div>

          <div aria-hidden="true" className="shrink-0" style={{ height: CTA_H_CSS }} />
          <SheetFooter className={`${CTA_BLOCK} animate-[sg-fade_300ms_ease]`}>
            <Button className="w-full" onClick={() => actions.runSearch()}>
              {searchCta(f)}
            </Button>
          </SheetFooter>
        </div>
      )}
    </div>
  );
}
