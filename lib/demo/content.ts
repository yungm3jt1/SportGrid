// DEMO: opisy, udogodnienia i zasady obiektów (teksty z prototypu) — usunie je pole `content` w Facility z /api/v1.
// Z API bierzemy to, co już jest prawdziwe: dyscypliny (resource.sports), "Wejście bez barier"
// (accessibility.stepFreeAccess) i godziny (school.rules). Reszta to teksty prototypu per rodzaj obiektu.
// Obiekty z OSM to prawdziwe miejsca: nie wolno im dopisywać wymyślonych „Tak” przy szatniach,
// więc udogodnienia mają „Brak danych”, a opis jest jawnie przykładowy.

import { DEMO_DATA_LABEL, SPORT_LABEL, type Facility, type School } from "@/lib/client";

export type ContentKind = "pool" | "hall" | "pitch";

export interface FacilityContent {
  about: string;
  /** Etykiety chipów w sekcji "Cena i aktywności". */
  sports: string[];
  /** [nazwa, wartość] — UI pogrubia wartość "Tak", resztę pokazuje szarym. */
  amenities: [string, string][];
  rules: string[];
  /** [dni, godziny] — "Poniedziałek–piątek", "16:00–21:00". */
  hoursRows: [string, string][];
  /** Nagłówek akordeonu: "Dziś do 21:00" albo "Dziś zamknięte". */
  hoursToday: string;
  /** "Godziny i ceny: dane demonstracyjne …" dla obiektów z OSM; null dla pilota. */
  dataNote: string | null;
  /** true = obiekt z importu OSM (prawdziwe miejsce, wymyślony grafik). */
  real: boolean;
}

export function contentKind(facility: Facility): ContentKind {
  return facility.kind === "POOL" ? "pool" : facility.kind === "PITCH" ? "pitch" : "hall";
}

const ABOUT: Record<ContentKind, string> = {
  pool: "Sześciotorowy basen o długości 25 metrów przy szkole. Po lekcjach otwarty dla mieszkańców: pływanie rekreacyjne na wspólnych torach, nad bezpieczeństwem czuwa ratownik.",
  hall: "Pełnowymiarowa sala gimnastyczna z parkietem i liniami do koszykówki oraz siatkówki. Po lekcjach wynajmowana w całości jednej grupie.",
  pitch: "Boisko ze sztuczną nawierzchnią i oświetleniem, ogrodzone. Po lekcjach udostępniane bezpłatnie jednej grupie na godzinę.",
};

// Basen: backend zna tylko SWIMMING — prototyp rozbija to na dwie aktywności.
const POOL_SPORTS = ["Pływanie rekreacyjne", "Nauka pływania"];

// Bez wiersza "Wejście bez barier" — ten dokładamy z prawdziwego accessibility.stepFreeAccess.
const AMENITIES: Record<ContentKind, [string, string][]> = {
  pool: [["Szatnie", "Tak"], ["Prysznice", "Tak"], ["Toalety", "Tak"], ["Ratownik", "Tak"]],
  hall: [["Szatnie", "Tak"], ["Prysznice", "Tak"], ["Toalety", "Tak"], ["Sprzęt", "Kosze, siatka, słupki"]],
  pitch: [["Szatnie", "Tak"], ["Prysznice", "Brak"], ["Toalety", "Tak"], ["Oświetlenie", "Tak"]],
};

/** Prefiks opisu prawdziwego obiektu — tekst rodzaju jest ogólny, nie opisuje tego konkretnego miejsca. */
export const SAMPLE_ABOUT_PREFIX = "Opis przykładowy.";
/** Wartość udogodnienia, o którym OSM nic nie mówi. */
export const NO_DATA = "Brak danych";

const RULES: Record<ContentKind, string[]> = {
  pool: [
    "Czepek jest obowiązkowy.",
    "Dzieci do 12 lat wchodzą tylko z dorosłym opiekunem.",
    "Wejście najpóźniej 15 minut po wybranej godzinie.",
  ],
  hall: [
    "Obuwie zmienne z jasną podeszwą.",
    "Sprzęt odkładamy na miejsce.",
    "Rezerwujący odpowiada za grupę i zamknięcie furtki.",
  ],
  pitch: ["Bez korków metalowych.", "Nie wnosimy szkła.", "Rezerwujący odpowiada za grupę i zamknięcie furtki."],
};

/** "09:00" → "9:00" — prototyp pisze godziny otwarcia bez zera wiodącego. */
const loose = (hm: string) => hm.replace(/^0(\d)/, "$1");

/** 0 = niedziela … 6 = sobota dla daty YYYY-MM-DD (południe UTC omija problemy ze strefą). */
export function weekdayOfYmd(ymd: string): number {
  return new Date(`${ymd}T12:00:00Z`).getUTCDay();
}

export function facilityContent(facility: Facility, school: School | undefined, todayYmd: string): FacilityContent {
  const kind = contentKind(facility);
  const sports =
    kind === "pool"
      ? POOL_SPORTS
      : [...new Set(facility.resources.flatMap((r) => r.sports))].map((s) => SPORT_LABEL[s] ?? s);
  const stepFree = facility.accessibility?.stepFreeAccess === true;
  const real = facility.origin?.source === "OSM";

  const r = school?.rules;
  const weekday = r ? `${loose(r.weekdayFrom)}–${loose(r.weekdayTo)}` : "Zamknięte";
  const weekend = r?.weekendFrom && r.weekendTo ? `${loose(r.weekendFrom)}–${loose(r.weekendTo)}` : "Zamknięte";

  const dow = weekdayOfYmd(todayYmd);
  const isWeekend = dow === 0 || dow === 6;
  const todayTo = r ? (isWeekend ? r.weekendTo : r.weekdayTo) : null;

  // Prawdziwy obiekt: te same wiersze (układ arkusza bez zmian), ale bez zmyślonych odpowiedzi.
  const amenities: [string, string][] = real
    ? [...AMENITIES[kind].map(([k]): [string, string] => [k, NO_DATA]), ["Wejście bez barier", NO_DATA]]
    : [...AMENITIES[kind], ["Wejście bez barier", stepFree ? "Tak" : "Nie"]];

  return {
    about: real ? `${SAMPLE_ABOUT_PREFIX} ${ABOUT[kind]}` : ABOUT[kind],
    sports,
    amenities,
    rules: RULES[kind],
    hoursRows: [
      ["Poniedziałek–piątek", weekday],
      ["Sobota", weekend],
      ["Niedziela", weekend],
    ],
    hoursToday: todayTo ? `Dziś do ${loose(todayTo)}` : "Dziś zamknięte",
    dataNote: real ? (facility.origin.dataNote ?? `Godziny i ceny: ${DEMO_DATA_LABEL}.`) : null,
    real,
  };
}
