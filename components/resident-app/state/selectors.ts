// Czyste funkcje pochodne — odpowiednik `renderVals()` z prototypu, ale liczone z prawdziwych danych API.
// Zasada: (stan, dane) → wartości do wyświetlenia. Bez efektów ubocznych, bez fetchy, bez Date.now()
// (czas przychodzi jako argument), dzięki czemu każdą funkcję można sprawdzić w izolacji.
// Komponenty UI nie liczą cen ani etykiet same — biorą je stąd, więc tekst jest w jednym miejscu.

import { formatTime, plural, warsawMinutes, warsawYmd, type Booking, type Resource, type Slot, type Ticket } from "@/lib/client";
import {
  DEMO_DURATIONS,
  LANE_MAX_PEOPLE,
  LANE_PRICE_GROSZE,
  PAY_METHODS,
  blockedLabel,
  buildDayGrid,
  dayWindow,
  durationMultiplier,
  facilityHasLane,
  prettyPhone,
  rankFacilities,
  DEMO_FALLBACK_PHONE,
} from "@/lib/demo";
import { ymdDot, weekdayShort, type FacilityView, type ResidentData } from "../data/useResidentData";
import type { Activity, Filters, GateStep, OrderSnapshot, ResidentState } from "./types";

// =====================================================================================
// Kolory tekstu (tokeny z ARCH) — selektory zwracają nazwę tonu + hex, UI wybiera, co mu wygodniej.
// =====================================================================================

export type Tone = "text" | "text-2" | "warn" | "muted" | "error";
export const TONE_COLOR: Record<Tone, string> = {
  text: "#F5F5F5",
  "text-2": "#A1A1AA",
  warn: "#E5B454",
  muted: "#8A8A93",
  error: "#FF8A7A",
};

// =====================================================================================
// Formatowanie (wzorce z prototypu)
// =====================================================================================

/** Kwota pełna: 2400 → "24,00 zł"; 0 → "Bezpłatnie" (prototyp `zl()`). */
export function zl(grosze: number): string {
  if (grosze === 0) return "Bezpłatnie";
  return `${(grosze / 100).toFixed(2).replace(".", ",")} zł`;
}

/** Kwota krótka: 2400 → "24 zł"; ułamki z przecinkiem "13,50 zł" (prototyp `short()` drukował kropkę). */
export function zlShort(grosze: number): string {
  const v = grosze / 100;
  return Number.isInteger(v) ? `${v} zł` : `${v.toFixed(2).replace(".", ",")} zł`;
}

/** "1 osoba", "2 osoby", "22 osoby", "5 osób" — ta sama reguła co `ppl()` w prototypie. */
export function peopleLabel(n: number): string {
  return plural(n, "osoba", "osoby", "osób");
}

/** "bilet" / "2 bilety" / "22 bilety" / "5 biletów" — poprawiona odmiana (prototyp miał "22 biletów"). */
export function ticketCountLabel(n: number): string {
  return n === 1 ? "bilet" : plural(n, "bilet", "bilety", "biletów");
}

/** "18:00" — godzina w strefie Warszawy. */
export const hhmm = (iso: string) => formatTime(iso);

/** "18:00–19:00" (półpauza jak w prototypie). */
export const rangeLabel = (startIso: string, endIso: string) => `${hhmm(startIso)}–${hhmm(endIso)}`;

const addMin = (iso: string, min: number) => new Date(Date.parse(iso) + min * 60_000).toISOString();

/** "Dziś" / "Jutro" / "Sob. 12.12" dla dowolnej daty względem dzisiaj (prototyp `dayWords`). */
export function dayWord(ymd: string, todayYmd: string): string {
  const diff = Math.round((Date.parse(`${ymd}T12:00:00Z`) - Date.parse(`${todayYmd}T12:00:00Z`)) / 86_400_000);
  if (diff === 0) return "Dziś";
  if (diff === 1) return "Jutro";
  return `${weekdayShort(ymd)} ${ymdDot(ymd)}`;
}

/** "Czw. 10.12" — data na bilecie (prototyp `dateShort`). */
export function dateShort(ymd: string): string {
  return `${weekdayShort(ymd)} ${ymdDot(ymd)}`;
}

/** Etykieta wybranego dnia w wierszach ("Dziś", "Jutro", "Sob. 12.12"). */
export function selectedDayWord(state: ResidentState, data: ResidentData): string {
  return data.days[state.filters.dayIndex]?.word ?? "Dziś";
}

// =====================================================================================
// Wyszukiwarka
// =====================================================================================

/** Godziny chipów wyszukiwarki (prototyp `hours`). */
export const SEARCH_HOURS = [16, 17, 18, 19, 20] as const;

/** Aktywności (prototyp `actData`); na home pokazujemy pierwsze cztery. */
export const ACTIVITIES: ReadonlyArray<{ id: Activity; label: string }> = [
  { id: "swim", label: "Pływanie" },
  { id: "foot", label: "Piłka nożna" },
  { id: "bask", label: "Koszykówka" },
  { id: "voll", label: "Siatkówka" },
  { id: "tenn", label: "Tenis" },
  { id: "other", label: "Inne" },
];
export const QUICK_ACTIVITIES = ACTIVITIES.slice(0, 4);

/** Kody dyscyplin backendu dla aktywności; null = dowolny zasób na wyłączność. */
const ACTIVITY_SPORTS: Record<Activity, string[] | null> = {
  swim: ["SWIMMING"],
  foot: ["FOOTBALL", "FUTSAL"],
  bask: ["BASKETBALL"],
  voll: ["VOLLEYBALL"],
  tenn: ["TENNIS"],
  other: null,
};

/** Segment "Bilet wstępu / Na wyłączność" ma sens tylko dla pływania. */
export const bothModes = (f: Filters) => f.activity === "swim";

/** Wyszukiwanie biletów na basen (a nie obiektu na wyłączność). */
export const isTicketSearch = (f: Filters) => f.activity === "swim" && f.mode === "ticket";

/** Tekst CTA wyszukiwarki. */
export const searchCta = (f: Filters) => (isTicketSearch(f) ? "Pokaż baseny" : "Pokaż wolne obiekty");

/** Pływanie (bilet albo tor DEMO) → lista basenów; reszta → sale i boiska. */
export const resultsKindFor = (f: Filters): "pool" | "venue" => (f.activity === "swim" ? "pool" : "venue");

/** Nagłówek paska wyników. */
export const queryTitle = (state: ResidentState) => (state.resultsKind === "pool" ? "Pływanie" : "Sala lub boisko");

/** "Dziś 18:00 · 2 osoby". */
export function querySub(state: ResidentState, data: ResidentData): string {
  return `${selectedDayWord(state, data)} ${state.filters.hour}:00 · ${peopleLabel(state.filters.party)}`;
}

/** Normalizacja jak w prototypie: małe litery, bez ogonków, ł → l. */
export function normText(t: string): string {
  return t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/g, "l");
}

// Dopasowanie podpowiedzi (nazwa, adres, szkoła, dyscypliny, wiele słów) żyje w screens/Search.tsx
// (`matchFacilities`) — jedna implementacja, żeby lista i komunikat „Nie znaleźliśmy…” nie mogły się rozjechać.
export const hasQuery = (state: ResidentState) => state.query.trim().length > 0;

// =====================================================================================
// Zasoby i siatka slotów
// =====================================================================================

/**
 * Zasób, który rezerwujemy w danym obiekcie dla aktywności:
 * basen → sesja CAPACITY; sala/boisko → pierwszy zasób EXCLUSIVE z pasującą dyscypliną,
 * a gdy aktywność nie pasuje (obiekt otwarty z mapy) → największy zasób EXCLUSIVE (sala główna, nie fitness).
 */
export function resourceFor(fv: FacilityView, activity: Activity): Resource | null {
  const rs = fv.facility.resources;
  if (fv.facility.kind === "POOL") return rs.find((r) => r.mode === "CAPACITY") ?? rs[0] ?? null;
  const excl = rs.filter((r) => r.mode === "EXCLUSIVE").sort((a, b) => b.capacity - a.capacity);
  const sports = ACTIVITY_SPORTS[activity];
  return (sports && excl.find((r) => r.sports.some((s) => sports.includes(s)))) || excl[0] || null;
}

/** Czy obiekt w ogóle ma zasób dla aktywności (do listy wyników). */
function matchesActivity(fv: FacilityView, activity: Activity): boolean {
  const sports = ACTIVITY_SPORTS[activity];
  return fv.facility.resources.some((r) => r.mode === "EXCLUSIVE" && (!sports || r.sports.some((s) => sports.includes(s))));
}

/** Jeden wiersz siatki dnia: wolny slot z API albo zajęty slot odtworzony z godzin otwarcia. */
export interface SlotRow {
  startAt: string;
  endAt: string;
  startMin: number;
  endMin: number;
  free: boolean;
  /** Wolne miejsca (CAPACITY) albo pojemność (EXCLUSIVE); 0 gdy zajęty. */
  remaining: number;
  /** Cena slotu z API (dla partySize=1), null gdy slot zajęty. */
  priceGrosze: number | null;
  /** "Zajęcia szkolne" / "Zajęte" dla zajętych; null dla wolnych. */
  reason: string | null;
}

/** Wolne sloty wybranego dnia dla zasobu. */
function freeSlotsFor(data: ResidentData, fv: FacilityView, resourceId: string): Slot[] {
  return (data.availability.get(fv.id) ?? []).filter((s) => s.resourceId === resourceId);
}

/**
 * Pełna siatka dnia (wolne + zajęte), rosnąco. Łączymy siatkę odtworzoną z godzin szkoły
 * z faktycznymi slotami API — gdyby okno MOSiR różniło się od godzin szkoły, wolny slot z API i tak się pojawi.
 */
export function dayRows(fv: FacilityView, resource: Resource, data: ResidentData): SlotRow[] {
  const ymd = data.dayYmd;
  const free = new Map(freeSlotsFor(data, fv, resource.id).map((s) => [Date.parse(s.startAt), s]));
  const rows = new Map<number, SlotRow>();
  for (const g of buildDayGrid(resource, fv.facility, fv.school, ymd)) {
    const s = free.get(Date.parse(g.startAt));
    rows.set(Date.parse(g.startAt), {
      ...g,
      free: Boolean(s),
      remaining: s?.remainingCapacity ?? 0,
      priceGrosze: s?.priceGrosze ?? null,
      reason: s ? null : blockedLabel(resource.id, ymd, g),
    });
  }
  for (const [t, s] of free) {
    if (rows.has(t)) continue;
    rows.set(t, {
      startAt: s.startAt,
      endAt: s.endAt,
      startMin: warsawMinutes(s.startAt),
      endMin: warsawMinutes(s.endAt),
      free: true,
      remaining: s.remainingCapacity,
      priceGrosze: s.priceGrosze,
      reason: null,
    });
  }
  return [...rows.values()].sort((a, b) => a.startMin - b.startMin);
}

/**
 * Slot "o godzinie H": zaczynający się w [H:00, H+1:00), a gdy takiego nie ma — najbliższy późniejszy.
 * Dzięki temu godzina z wyszukiwarki przenosi się na siatkę obiektu (hala 90 min: 18:45 dla "18:00").
 */
export function rowAtHour<T extends { startMin: number }>(rows: T[], hour: number): T | undefined {
  const from = hour * 60;
  return rows.find((r) => r.startMin >= from && r.startMin < from + 60) ?? rows.find((r) => r.startMin >= from);
}

/** Najdłuższy ciąg sąsiednich wolnych wierszy zaczynający się od `start` (indeks). */
function freeRunFrom(rows: SlotRow[], start: number): SlotRow[] {
  const out: SlotRow[] = [];
  for (let i = start; i < rows.length && rows[i].free; i++) out.push(rows[i]);
  return out;
}

/** Jednostka ceny obiektu na wyłączność: 60 min → "za godzinę", inaczej "za 90 min". */
function perSlotUnit(resource: Resource): string {
  return resource.durationMinutes === 60 ? "za godzinę" : `za ${resource.durationMinutes} min`;
}

/** Maksymalna liczba osób dla zamówienia (egzekwowana w stepperze — poprawka prototypu). */
export function partyMaxFor(fv: FacilityView, resource: Resource | null, exclusive: boolean, lane: boolean): number {
  if (lane) return LANE_MAX_PEOPLE;
  const byFacility = Math.min(30, fv.facility.rules.maxPeople);
  return exclusive && resource ? Math.min(byFacility, resource.capacity) : byFacility;
}

// =====================================================================================
// Dostępność (prototyp `availOf`)
// =====================================================================================

export interface Availability {
  text: string;
  tone: Tone;
  color: string;
  /** Czy jest termin pasujący do filtrów (godzina + liczba osób). */
  available: boolean;
  /** Dopasowany wiersz (start rezerwacji domyślnej). */
  row: SlotRow | null;
  /** Obłożenie 0..1 do rankingu (DEMO ranking). */
  occupancy: number;
}

const tone = (t: Tone) => ({ tone: t, color: TONE_COLOR[t] });

/**
 * Tekst dostępności obiektu dla filtrów:
 * - bilet na basen: progi prototypu ≥12 / ≥5 / mniej wolnych miejsc o wybranej godzinie,
 * - na wyłączność: "Wolna 18:00–21:00" (sala) / "Wolny …" (boisko, tor) z realnego ciągu wolnych slotów.
 */
export function availabilityOf(
  fv: FacilityView,
  filters: Filters,
  data: ResidentData,
  opts: { lane?: boolean } = {},
): Availability {
  const resource = resourceFor(fv, filters.activity);
  const none = (text: string): Availability => ({ text, ...tone("muted"), available: false, row: null, occupancy: 1 });
  if (!resource) return none(`Brak wolnych o ${filters.hour}:00`);
  const rows = dayRows(fv, resource, data);
  const exclusive = fv.facility.kind !== "POOL" || Boolean(opts.lane);

  if (!exclusive) {
    const row = rowAtHour(rows, filters.hour);
    if (!row || !row.free || row.remaining < filters.party) return none(`Brak wolnych o ${filters.hour}:00`);
    const n = row.remaining;
    const occupancy = 1 - n / Math.max(1, resource.capacity);
    if (n >= 12) return { text: "Dużo wolnych miejsc", ...tone("text"), available: true, row, occupancy };
    if (n >= 5) return { text: "Dostępne miejsca", ...tone("text-2"), available: true, row, occupancy };
    return { text: "Mało wolnych miejsc", ...tone("warn"), available: true, row, occupancy };
  }

  const max = partyMaxFor(fv, resource, true, Boolean(opts.lane));
  if (filters.party > max) return none(`Najwyżej ${peopleLabel(max)}`);
  const freeRows = rows.filter((r) => r.free && (!opts.lane || r.remaining >= filters.party));
  const row = rowAtHour(freeRows, filters.hour);
  // Obłożenie EXCLUSIVE = udział zajętych slotów w całym dniu (0 wolny / 1 zajęty, uśrednione).
  const occupancy = rows.length ? 1 - rows.filter((r) => r.free).length / rows.length : 1;
  if (!row) return { ...none(`Brak wolnych o ${filters.hour}:00`), occupancy };
  const run = freeRunFrom(rows, rows.indexOf(row));
  const last = run[run.length - 1] ?? row;
  const word = fv.kind === "hall" && !opts.lane ? "Wolna" : "Wolny";
  return {
    text: `${word} ${hhmm(row.startAt)}–${hhmm(last.endAt)}`,
    ...tone("text-2"),
    available: true,
    row,
    occupancy,
  };
}

// =====================================================================================
// Wyniki
// =====================================================================================

export interface ResultItem {
  id: string;
  name: string;
  /** Etykieta "Polecany" (zwycięzca rankingu DEMO). */
  top: boolean;
  /** "16 min pieszo" */
  walk: string;
  avail: string;
  tone: Tone;
  color: string;
  /** "12 zł" / "0 zł" */
  price: string;
  /** "za osobę" / "za godzinę" / "bezpłatnie" */
  unit: string;
  available: boolean;
}

/** Tryb listy basenów: tor na wyłączność (DEMO), gdy wybrano pływanie + "Na wyłączność". */
const laneSearch = (state: ResidentState) => state.resultsKind === "pool" && state.filters.mode === "excl";

/** Kandydaci do listy: baseny albo obiekty z zasobem pasującym do aktywności. */
export function resultCandidates(state: ResidentState, data: ResidentData): FacilityView[] {
  if (state.resultsKind === "pool") return data.facilities.filter((f) => f.facility.kind === "POOL");
  return data.facilities.filter((f) => f.facility.kind !== "POOL" && matchesActivity(f, state.filters.activity));
}

/** Lista wyników posortowana rankingiem DEMO (70% luźniej niż średnia, 30% bliżej). */
export function resultsList(state: ResidentState, data: ResidentData): ResultItem[] {
  const lane = laneSearch(state);
  const items = resultCandidates(state, data).map((fv) => {
    const a = availabilityOf(fv, state.filters, data, { lane });
    const resource = resourceFor(fv, state.filters.activity);
    let price = "0 zł";
    let unit = "bezpłatnie";
    if (lane) {
      price = zlShort(LANE_PRICE_GROSZE);
      unit = "za godzinę";
    } else if (fv.facility.kind === "POOL") {
      price = zlShort(resource?.priceGrossGrosze ?? 0);
      unit = "za osobę";
    } else if (resource && resource.priceGrossGrosze > 0) {
      price = zlShort(resource.priceGrossGrosze);
      unit = perSlotUnit(resource);
    }
    return { fv, a, price, unit };
  });
  const ranked = rankFacilities(
    items.map((x) => ({ id: x.fv.id, occupancy: x.a.occupancy, distanceM: x.fv.distanceM, available: x.a.available })),
  );
  const byId = new Map(items.map((x) => [x.fv.id, x]));
  return ranked.map((r) => {
    const x = byId.get(r.id)!;
    return {
      id: x.fv.id,
      name: x.fv.name,
      top: r.top,
      walk: `${x.fv.walkLabel} pieszo`,
      avail: x.a.text,
      tone: x.a.tone,
      color: x.a.color,
      price: x.price,
      unit: x.unit,
      available: x.a.available,
    };
  });
}

/** Szkielet trwa min. 650 ms (timer w store) i dłużej, jeśli API jeszcze nie odpowiedziało. */
export function isResultsLoading(state: ResidentState, data: ResidentData): boolean {
  return state.resultsLoading || data.status !== "ready" || data.availabilityLoading;
}

/** Zaznaczony wynik: wybór użytkownika, a domyślnie pierwszy z rankingu. */
export function selectedResultId(state: ResidentState, list: ResultItem[]): string | null {
  return list.some((r) => r.id === state.selectedId) ? state.selectedId : (list[0]?.id ?? null);
}

/** "Wybierz Basen ZS 105" / "Szukamy obiektów". */
export function chooseLabel(state: ResidentState, data: ResidentData, list = resultsList(state, data)): string {
  if (isResultsLoading(state, data)) return "Szukamy obiektów";
  const id = selectedResultId(state, list);
  const fv = id ? data.facilityById.get(id) : undefined;
  return fv ? `Wybierz ${fv.name}` : "Brak obiektów";
}

/** Notka w rozwiniętej liście (tekst prototypu). */
export const RESULTS_NOTE =
  "Najpierw pokazujemy obiekty, w których jest luźniej i do których masz blisko. Wybór zawsze należy do Ciebie.";

// =====================================================================================
// Zamówienie w arkuszu obiektu
// =====================================================================================

export interface HourChip {
  startAt: string;
  /** Pełna godzina chipa (do pickHour). */
  hour: number;
  label: string;
  /** "18 miejsc" — z poprawną odmianą ("3 miejsca"). */
  left: string;
  on: boolean;
  remaining: number;
  /** Sesja niedostępna (zajęcia szkolne / pełno / po czasie) — chip zostaje klikalny jak w prototypie. */
  blocked: boolean;
}

export interface ExclRow {
  startAt: string;
  /** "18:00–19:00" */
  time: string;
  /** cena / "Bezpłatnie" / "Zajęcia szkolne" / "Zajęte" / "Twoja rezerwacja" */
  label: string;
  on: boolean;
  blocked: boolean;
}

export interface OrderView {
  fv: FacilityView;
  resource: Resource;
  /** Na wyłączność: sala/boisko albo tor na basenie. */
  exclusive: boolean;
  lane: boolean;
  hasLane: boolean;
  ymd: string;
  rows: SlotRow[];
  /** Efektywnie wybrane wiersze (ciągłe). Puste = brak terminu. */
  selected: SlotRow[];
  // tryb biletowy
  hourChips: HourChip[];
  places: number;
  capacity: number;
  placesLine: string;
  durs: { min: 60 | 90; label: string; on: boolean }[];
  // tryb na wyłączność
  slotRows: ExclRow[];
  slotsHint: string;
  // wspólne
  displayStartAt: string | null;
  displayEndAt: string | null;
  /** "18:00–19:00" */
  range: string;
  dayWord: string;
  unitGrosze: number;
  totalGrosze: number;
  free: boolean;
  tooMany: boolean;
  noSlot: boolean;
  partyMax: number;
  peopleHint: string;
  priceBig: string;
  priceUnit: string;
  /** Wiersze podsumowania pod paskiem trasy: [etykieta, wartość]. */
  summaryRows: [string, string][];
  avail: Availability;
  walkLabel: string;
  totalLabel: string;
  total: string;
  cta: string;
  ctaOff: boolean;
  /** Spinner w CTA ("Rezerwujemy"). */
  freeBusy: boolean;
  access: "gate" | "qr";
  useGate: boolean;
  entryTitle: string;
  entryText: string;
  laneLabel: string;
  sports: string[];
}

/**
 * Wszystko, co pokazuje arkusz obiektu i jego stopka. `null` gdy obiekt nie jest (jeszcze) znany.
 * Selekcja: tryb biletowy → jedna sesja (wybrana albo "o godzinie" z filtrów);
 * na wyłączność → wybrane sloty, a domyślnie jeden wolny slot o godzinie z wyszukiwarki.
 */
export function selectOrder(state: ResidentState, data: ResidentData): OrderView | null {
  const fv = state.facilityId ? data.facilityById.get(state.facilityId) : undefined;
  if (!fv) return null;
  const resource = resourceFor(fv, state.filters.activity);
  if (!resource) return null;
  const { filters, order } = state;
  const hasLane = facilityHasLane(fv.facility.kind);
  const lane = hasLane && order.lane;
  const exclusive = fv.facility.kind !== "POOL" || lane;
  const rows = dayRows(fv, resource, data);
  const ymd = data.dayYmd;
  const dw = selectedDayWord(state, data);
  const partyMax = partyMaxFor(fv, resource, exclusive, lane);
  const party = filters.party;

  // --- efektywna selekcja ---
  let selected: SlotRow[] = [];
  if (!exclusive) {
    const chosen = rows.find((r) => r.startAt === order.slotStarts[0]);
    const row = chosen ?? rowAtHour(rows, filters.hour) ?? rows[rows.length - 1];
    selected = row ? [row] : [];
  } else {
    // Tor DEMO: sesja musi mieć tyle wolnych miejsc, ile osób (pod spodem hold sesji z partySize).
    const usable = (r: SlotRow | undefined): r is SlotRow => Boolean(r && r.free && (!lane || r.remaining >= party));
    const picked = order.slotStarts.map((s) => rows.find((r) => r.startAt === s)).filter(usable);
    if (picked.length) selected = picked;
    else {
      const def = rowAtHour(rows.filter(usable), filters.hour);
      selected = def ? [def] : [];
    }
  }
  const first = selected[0] ?? null;
  const last = selected[selected.length - 1] ?? null;

  // --- zakres wyświetlany ---
  // DEMO: bilet na basen pokazuje 60/90 min (backend: sesja 45 min), tor pokazuje pełne godziny.
  let displayStartAt: string | null = first?.startAt ?? null;
  let displayEndAt: string | null = null;
  if (first && last) {
    if (!exclusive) displayEndAt = addMin(first.startAt, order.durationMin);
    else if (lane) displayEndAt = addMin(last.startAt, 60);
    else displayEndAt = last.endAt;
  }
  if (!first) displayStartAt = null;
  const range = displayStartAt && displayEndAt ? rangeLabel(displayStartAt, displayEndAt) : "";

  // --- ceny ---
  const unitGrosze = lane ? LANE_PRICE_GROSZE : resource.priceGrossGrosze;
  let totalGrosze: number;
  if (!exclusive) totalGrosze = Math.round(unitGrosze * durationMultiplier(order.durationMin) * party);
  else if (lane) totalGrosze = unitGrosze * selected.length;
  else totalGrosze = selected.reduce((s, r) => s + (r.priceGrosze ?? unitGrosze), 0);
  const free = totalGrosze === 0 && selected.length > 0;

  // --- tryb biletowy ---
  const session = !exclusive ? first : null;
  const places = session?.free ? session.remaining : 0;
  const hourChips: HourChip[] = !exclusive
    ? rows.map((r) => ({
        startAt: r.startAt,
        hour: Math.floor(r.startMin / 60),
        label: hhmm(r.startAt),
        left: plural(r.free ? r.remaining : 0, "miejsce", "miejsca", "miejsc"),
        on: r.startAt === session?.startAt,
        remaining: r.free ? r.remaining : 0,
        blocked: !r.free,
      }))
    : [];
  const placesLine = session ? `O ${hhmm(session.startAt)} wolnych jest ${places} z ${resource.capacity} miejsc.` : "";
  const durs = DEMO_DURATIONS.map((d) => ({
    min: d.min,
    label: `${d.label} · ${zlShort(Math.round(unitGrosze * d.multiplier))}`,
    on: order.durationMin === d.min,
  }));

  // --- tryb na wyłączność ---
  const selectedStarts = new Set(selected.map((r) => r.startAt));
  const slotRows: ExclRow[] = exclusive
    ? rows.map((r) => {
        const on = selectedStarts.has(r.startAt);
        const blocked = !r.free || (lane && r.remaining < party);
        const display = lane ? rangeLabel(r.startAt, addMin(r.startAt, 60)) : rangeLabel(r.startAt, r.endAt);
        return {
          startAt: r.startAt,
          time: display,
          label: on ? "Twoja rezerwacja" : blocked ? (r.reason ?? "Zajęte") : unitGrosze === 0 ? "Bezpłatnie" : zlShort(unitGrosze),
          on,
          blocked,
        };
      })
    : [];

  // --- walidacja ---
  const noSlot = selected.length === 0;
  const tooMany = !exclusive ? !noSlot && party > places : party > partyMax;

  // --- teksty ---
  const priceBig = unitGrosze === 0 ? "Bezpłatnie" : zlShort(unitGrosze);
  const priceUnit =
    unitGrosze === 0
      ? "za godzinę, cały obiekt"
      : !exclusive
        ? "za godzinę od osoby"
        : lane
          ? "za godzinę, cały tor"
          : `${perSlotUnit(resource)}, cały obiekt`;
  const useGate = exclusive && fv.access === "gate";
  const scope = lane ? "Tor na wyłączność" : fv.kind === "hall" ? "Cała sala" : "Całe boisko";
  const durLabel = DEMO_DURATIONS.find((d) => d.min === order.durationMin)?.label ?? "60 min";
  const kiedy = range ? `${dw} ${range}` : dw;
  const openTo = dayWindow(fv.school, ymd)?.to;
  const openToLabel = openTo != null ? `${Math.floor(openTo / 60)}:${String(openTo % 60).padStart(2, "0")}` : "";
  const summaryRows: [string, string][] = exclusive
    ? [
        ["Rezerwacja", `${scope}, ${peopleLabel(party)}`],
        ["Kiedy", kiedy],
        ["Wejście", useGate ? "Furtka otwierana z telefonu" : "Kod QR przy wejściu"],
        ["Płatność", free ? "Bez opłat" : "BLIK"],
      ]
    : [
        ["Bilety", `${party} × wstęp ${durLabel}`],
        ["Kiedy", kiedy],
        ["Wejście", openToLabel ? `Kod QR, otwarte do ${openToLabel}` : "Kod QR przy wejściu"],
        ["Płatność", "BLIK"],
      ];

  const freeBusy = state.pay.step === "free";
  let cta: string;
  if (noSlot) cta = "Brak wolnych terminów";
  else if (tooMany) cta = !exclusive && first ? `Za mało miejsc o ${hhmm(first.startAt)}` : `Najwyżej ${peopleLabel(partyMax)}`;
  else if (freeBusy) cta = "Rezerwujemy";
  else if (free) cta = "Zarezerwuj bezpłatnie";
  else if (exclusive) cta = `Zarezerwuj · ${zlShort(totalGrosze)}`;
  else cta = `Kup ${ticketCountLabel(party)} · ${zlShort(totalGrosze)}`;

  return {
    fv,
    resource,
    exclusive,
    lane,
    hasLane,
    ymd,
    rows,
    selected,
    hourChips,
    places,
    capacity: resource.capacity,
    placesLine,
    durs,
    slotRows,
    slotsHint: "Dotknij sąsiednich godzin, żeby przedłużyć rezerwację.",
    displayStartAt,
    displayEndAt,
    range,
    dayWord: dw,
    unitGrosze,
    totalGrosze,
    free,
    tooMany,
    noSlot,
    partyMax,
    peopleHint: exclusive ? `Najwyżej ${partyMax}` : "Jeden kod QR dla całej grupy",
    priceBig,
    priceUnit,
    summaryRows,
    avail: availabilityOf(fv, filters, data, { lane }),
    walkLabel: `${fv.walkLabel} pieszo · ${fv.distLabel}`,
    totalLabel: free ? "Bez opłat" : "Do zapłaty",
    total: free ? "0,00 zł" : zl(totalGrosze),
    cta,
    ctaOff: noSlot || tooMany,
    freeBusy,
    access: fv.access,
    useGate,
    entryTitle: useGate ? "Furtka otwierana z telefonu" : "Kod QR sprawdza pracownik",
    entryText: useGate
      ? "W czasie rezerwacji otwierasz furtkę przyciskiem w aplikacji. Bez kluczy i bez czekania na obsługę."
      : "Po zakupie dostajesz kod QR. Pokazujesz go pracownikowi przy wejściu, który skanuje go jeden raz.",
    laneLabel: lane ? "Wróć do biletów wstępu" : "Zarezerwuj tor na wyłączność",
    sports: fv.content.sports,
  };
}

/** Migawka zamówienia do holdów i arkusza płatności (patrz OrderSnapshot w types.ts). */
export function snapshotOf(o: OrderView, party: number, groupId?: string): OrderSnapshot | null {
  if (!o.displayStartAt || !o.displayEndAt || o.selected.length === 0) return null;
  return {
    facilityId: o.fv.id,
    resourceId: o.resource.id,
    slots: o.selected.map((r) => ({ startAt: r.startAt, endAt: r.endAt })),
    displayStartAt: o.displayStartAt,
    displayEndAt: o.displayEndAt,
    partySize: party,
    totalGrosze: o.totalGrosze,
    exclusive: o.exclusive,
    ymd: o.ymd,
    summary: `${o.fv.name} · ${o.range}`,
    groupId: o.fv.facility.rules.bookingMode === "GROUPS_ONLY" ? groupId : undefined,
  };
}

// =====================================================================================
// Płatność
// =====================================================================================

export interface PayView {
  open: boolean;
  paying: boolean;
  title: string;
  total: string;
  summary: string;
  stepMethod: boolean;
  stepBlik: boolean;
  stepBank: boolean;
  failed: boolean;
  capacity: boolean;
  hasCta: boolean;
  off: boolean;
  label: string;
  methods: { label: string; sub: string; on: boolean }[];
  /** Hold jeszcze się zakłada (bookingIds puste) — CTA czeka. */
  holding: boolean;
}

const PAY_OPEN_STEPS = new Set(["method", "blik", "bank", "processing", "failed", "capacity"]);

/** Arkusz płatności — liczony z migawki, nie z bieżącej dostępności. */
export function payView(state: ResidentState): PayView {
  const p = state.pay;
  const snap = p.snapshot;
  const total = snap ? zl(snap.totalGrosze) : "";
  const paying = p.step === "processing" || p.step === "bank";
  return {
    open: state.screen === "facility" && state.auth.step === "none" && PAY_OPEN_STEPS.has(p.step),
    paying,
    title: p.step === "blik" || p.step === "bank" ? "BLIK" : "Płatność",
    total,
    summary: snap?.summary ?? "",
    stepMethod: p.step === "method" || p.step === "processing" || p.step === "failed" || p.step === "capacity",
    stepBlik: p.step === "blik",
    stepBank: p.step === "bank",
    failed: p.step === "failed",
    capacity: p.step === "capacity",
    hasCta: p.step !== "bank",
    off: p.step === "blik" && p.blik.length < 6,
    label:
      p.step === "processing"
        ? "Przetwarzamy płatność"
        : p.step === "failed"
          ? "Spróbuj ponownie"
          : p.step === "capacity"
            ? "Zmień termin"
            : p.step === "blik" || p.method !== 0
              ? `Zapłać ${total}`
              : "Dalej",
    methods: PAY_METHODS.map((m, i) => ({ ...m, on: p.method === i })),
    holding: p.step !== "none" && p.step !== "capacity" && p.bookingIds.length === 0,
  };
}

/** "trzymamy miejsca 14:59" — `remainingMs` z useServerCountdown(holdExpiresAt, skewMs). */
export function holdLabel(remainingMs: number): string {
  const s = Math.max(0, Math.ceil(remainingMs / 1000));
  return `trzymamy miejsca ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Teksty alertów arkusza płatności (prototyp). */
export const PAY_FAILED_TEXT = "Płatność nie przeszła. Nie pobraliśmy pieniędzy.";
export const PAY_CAPACITY_TEXT = "Ktoś był szybszy i na tę godzinę zabrakło miejsc. Wybierz inny termin.";

// =====================================================================================
// Logowanie (DEMO SMS) i profil
// =====================================================================================

export interface AuthView {
  open: boolean;
  phoneStep: boolean;
  sending: boolean;
  codeStep: boolean;
  verifying: boolean;
  phoneOff: boolean;
  phoneCta: string;
  codeHint: string;
  phonePretty: string;
}

export function authView(state: ResidentState): AuthView {
  const a = state.auth;
  return {
    open: a.step !== "none",
    phoneStep: a.step === "phone" || a.step === "sending",
    sending: a.step === "sending",
    codeStep: a.step === "code" || a.step === "verifying",
    verifying: a.step === "verifying",
    phoneOff: a.phone.length !== 9 || a.step === "sending",
    phoneCta: a.step === "sending" ? "Wysyłamy kod" : "Wyślij kod",
    codeHint: a.step === "verifying" ? "Sprawdzamy kod" : "Tryb demo: zadziała dowolny kod.",
    phonePretty: prettyPhone(a.phone),
  };
}

/** "+48 600 100 200" dla profilu zalogowanego użytkownika (DEMO: numer z udawanego SMS-a). */
export function profilePhone(state: ResidentState): string {
  return prettyPhone(state.userPhone ?? DEMO_FALLBACK_PHONE);
}

// =====================================================================================
// Ekran "potwierdzone"
// =====================================================================================

export interface ConfirmedView {
  title: string;
  text: string;
  rows: [string, string][];
  accessCta: string;
  useGate: boolean;
}

export function confirmedView(state: ResidentState, data: ResidentData): ConfirmedView | null {
  const o = state.lastOrder;
  if (!o) return null;
  const fv = data.facilityById.get(o.facilityId);
  const useGate = o.exclusive && fv?.access === "gate";
  const free = o.totalGrosze === 0;
  return {
    title: o.exclusive ? "Rezerwacja potwierdzona" : "Bilet kupiony",
    text: useGate
      ? `Podejdź do wejścia bocznego i otwórz furtkę z aplikacji. Zadziała od ${hhmm(addMin(o.startAt, -15))}.`
      : "Przy wejściu pokaż kod QR pracownikowi. Kod działa jeden raz dla całej grupy.",
    rows: [
      ["Obiekt", fv?.name ?? ""],
      ["Kiedy", `${dayWord(o.ymd, data.todayYmd)} ${rangeLabel(o.startAt, o.endAt)}`],
      ["Osoby", String(o.partySize)],
      [free ? "Opłata" : "Zapłacono", free ? "Bez opłat" : `${zl(o.totalGrosze)} · ${o.methodLabel}`],
    ],
    accessCta: useGate ? "Otwórz rezerwację" : "Pokaż bilet",
    useGate,
  };
}

// =====================================================================================
// Bilety
// =====================================================================================

/** Kilka sąsiednich rezerwacji z jednego zamówienia (np. 18:00 i 19:00) pokazujemy jako jeden bilet. */
export interface BookingGroup {
  key: string;
  bookings: Booking[];
  facilityId: string;
  fv: FacilityView | undefined;
  resource: Resource | undefined;
  exclusive: boolean;
  startAt: string;
  endAt: string;
  partySize: number;
  status: Booking["status"];
  ymd: string;
}

const GAP_TOLERANCE_MS = 60_000;

/** Grupuje rezerwacje: ten sam zasób, status i liczba osób, a przerwa ≤ bufor obiektu. Pomija aktywne holdy. */
export function groupBookings(bookings: Booking[], data: ResidentData): BookingGroup[] {
  const sorted = bookings
    .filter((b) => b.status !== "HOLD")
    .sort((a, b) => a.startAt.localeCompare(b.startAt) || a.id.localeCompare(b.id));
  const groups: BookingGroup[] = [];
  for (const b of sorted) {
    const info = data.catalog?.resourceById.get(b.resourceId);
    const prev = groups[groups.length - 1];
    const buffer = (info?.facility.rules.bufferMinutes ?? 0) * 60_000;
    const lastB = prev?.bookings[prev.bookings.length - 1];
    if (
      prev &&
      lastB &&
      lastB.resourceId === b.resourceId &&
      lastB.status === b.status &&
      lastB.partySize === b.partySize &&
      Date.parse(b.startAt) - Date.parse(lastB.endAt) <= buffer + GAP_TOLERANCE_MS
    ) {
      prev.bookings.push(b);
      prev.endAt = b.endAt;
      continue;
    }
    const facilityId = info?.facility.id ?? "";
    groups.push({
      key: b.id,
      bookings: [b],
      facilityId,
      fv: data.facilityById.get(facilityId),
      resource: info?.resource,
      exclusive: info?.resource.mode !== "CAPACITY",
      startAt: b.startAt,
      endAt: b.endAt,
      partySize: b.partySize,
      status: b.status,
      ymd: warsawYmd(b.startAt),
    });
  }
  return groups;
}

/** Grupa zawierająca rezerwację `bookingId`. */
export function groupOf(bookingId: string | null, data: ResidentData): BookingGroup | null {
  if (!bookingId || !data.bookings) return null;
  return groupBookings(data.bookings, data).find((g) => g.bookings.some((b) => b.id === bookingId)) ?? null;
}

export interface TicketRow {
  key: string;
  /** Rezerwacja otwierana po kliknięciu (pierwsza z grupy). */
  bookingId: string;
  name: string;
  meta: string;
  /** "Kod QR" / "Furtka" (nadchodzące) */
  tag: string;
  /** "Wykorzystany" / "Wygasły" / "Anulowany" (historia) */
  status: string;
  statusTone: Tone;
  access: "gate" | "qr";
  /** "Otwórz furtkę" / "Pokaż bilet" (sekcja Teraz) */
  cta: string;
}

export interface TicketSections {
  now: TicketRow[];
  upcoming: TicketRow[];
  history: TicketRow[];
  empty: boolean;
}

const QUARTER_MS = 15 * 60_000;

/** Nazwa wyświetlana także dla obiektów ukrytych (np. orlik w serwisie) — historia musi je pokazać. */
function groupName(g: BookingGroup, data: ResidentData): string {
  if (g.fv) return g.fv.name;
  const f = data.catalog?.facilityById.get(g.facilityId);
  return f ? f.name.replace(/\s*\(demo\)\s*$/i, "") : "Obiekt";
}

function groupScope(g: BookingGroup): string {
  const kind = g.fv?.kind ?? (g.resource?.facilityId.startsWith("hall") ? "hall" : "pitch");
  return kind === "hall" ? "cała sala" : "całe boisko";
}

/**
 * Podział "Moje bilety": Teraz (bilet ważny teraz albo dzisiejszy, jeszcze nie skończony),
 * Nadchodzące, Historia (po czasie, anulowane, wygasłe). Kolejność: Historia od najnowszych.
 */
export function ticketSections(data: ResidentData, nowMs = data.nowMs): TicketSections {
  const groups = groupBookings(data.bookings ?? [], data);
  const out: TicketSections = { now: [], upcoming: [], history: [], empty: groups.length === 0 };
  for (const g of groups) {
    const fvAccess = g.fv?.access ?? "gate";
    const access: "gate" | "qr" = g.exclusive ? fvAccess : "qr";
    const start = Date.parse(g.startAt);
    const validUntil = Date.parse(g.endAt) + QUARTER_MS;
    const range = rangeLabel(g.startAt, g.endAt);
    const dw = dayWord(g.ymd, data.todayYmd);
    const base = { key: g.key, bookingId: g.bookings[0].id, name: groupName(g, data), access };
    const ended = g.status === "CANCELLED" || g.status === "EXPIRED" || g.status === "COMPLETED" || validUntil < nowMs;
    if (ended) {
      const status = g.status === "CANCELLED" ? "Anulowany" : g.status === "EXPIRED" ? "Wygasły" : "Wykorzystany";
      out.history.push({
        ...base,
        meta: `${ymdDot(g.ymd)}, ${g.exclusive ? `${range} · ${groupScope(g)}` : `${hhmm(g.startAt)} · ${peopleLabel(g.partySize)}`}`,
        tag: "",
        status,
        statusTone: g.status === "CANCELLED" ? "error" : "text-2",
        cta: "",
      });
      continue;
    }
    const isNow = (start - QUARTER_MS <= nowMs && nowMs <= validUntil) || g.ymd === data.todayYmd;
    if (isNow) {
      out.now.push({
        ...base,
        meta: `${dw} ${range} · ${peopleLabel(g.partySize)} · ${g.exclusive ? "na wyłączność" : "bilet wstępu"}`,
        tag: "",
        status: "",
        statusTone: "text-2",
        cta: access === "gate" ? "Otwórz furtkę" : "Pokaż bilet",
      });
    } else {
      out.upcoming.push({
        ...base,
        meta: g.exclusive
          ? `${dw}, ${range} · ${groupScope(g)}`
          : `${dw}, ${hhmm(g.startAt)} · ${peopleLabel(g.partySize)} · bilet wstępu`,
        tag: access === "gate" ? "Furtka" : "Kod QR",
        status: "",
        statusTone: "text-2",
        cta: "",
      });
    }
  }
  out.history.reverse();
  return out;
}

export interface TicketView {
  bookingId: string;
  facilityId: string;
  name: string;
  /** "Bilet wstępu · pływanie" / "Rezerwacja · na wyłączność" */
  type: string;
  /** "Czw. 10.12" */
  date: string;
  range: string;
  people: string;
  /** Kod biletu z serwera (null = jeszcze się ładuje). */
  code: string | null;
  codeError: unknown;
  /** "Ważny od 17:45 do 19:15" */
  valid: string;
  /** "Aktywny" / "Nadchodzący" / "Wykorzystany" / "Anulowany" / "Wygasły" */
  status: string;
  active: boolean;
}

/** Okno ważności grupy: z biletów serwera, a do czasu ich pobrania — start−15 / koniec+15 (reguła backendu). */
export function validityOf(g: BookingGroup, data: ResidentData): { from: number; until: number } {
  const t0: Ticket | undefined = data.tickets.get(g.bookings[0].id);
  const t1: Ticket | undefined = data.tickets.get(g.bookings[g.bookings.length - 1].id);
  return {
    from: t0 ? Date.parse(t0.validFrom) : Date.parse(g.startAt) - QUARTER_MS,
    until: t1 ? Date.parse(t1.validUntil) : Date.parse(g.endAt) + QUARTER_MS,
  };
}

export function ticketView(state: ResidentState, data: ResidentData, nowMs = data.nowMs): TicketView | null {
  const g = groupOf(state.ticketBookingId, data);
  // Bez katalogu grupa nie zna obiektu ani trybu zasobu — bilet z linku pokazałby „Obiekt · na wyłączność”
  // dla biletu na basen. Do czasu wczytania katalogu TicketView pokazuje „Wczytujemy bilet”.
  if (!g || !data.catalog) return null;
  // Kod pokazujemy dla otwartej rezerwacji, nie „pierwszej z grupy”: dwa zakupy na ten sam termin tworzą
  // jedną grupę, a useResidentData pobiera bilet tylko dla ticketBookingId — inaczej QR nigdy by się nie wczytał.
  const first = g.bookings.find((b) => b.id === state.ticketBookingId) ?? g.bookings[0];
  const ticket = data.tickets.get(first.id);
  const v = validityOf(g, data);
  const past = v.until < nowMs;
  // Bilet przed oknem wejścia nie jest jeszcze „Aktywny” — ta sama zasada co pigułka furtki „Nadchodząca”
  // (gatePhase: nowMs < v.from → early). Prototyp znał tylko stan aktywny.
  const early = nowMs < v.from;
  const status =
    g.status === "CANCELLED"
      ? "Anulowany"
      : g.status === "EXPIRED"
        ? "Wygasły"
        : past || g.status === "COMPLETED"
          ? "Wykorzystany"
          : early
            ? "Nadchodzący"
            : "Aktywny";
  return {
    bookingId: first.id,
    facilityId: g.facilityId,
    name: groupName(g, data),
    type: g.exclusive ? "Rezerwacja · na wyłączność" : "Bilet wstępu · pływanie",
    date: dateShort(g.ymd),
    range: rangeLabel(g.startAt, g.endAt),
    people: String(g.partySize),
    code: ticket?.code ?? null,
    codeError: data.ticketErrors.get(first.id),
    valid: `Ważny od ${hhmm(new Date(v.from).toISOString())} do ${hhmm(new Date(v.until).toISOString())}`,
    status,
    active: status === "Aktywny",
  };
}

// =====================================================================================
// Furtka
// =====================================================================================

export type GatePhase = Exclude<GateStep, "idle"> | "ready";
export type GateButton = "white" | "busy" | "ghost" | "denied" | "offline";

export interface GateView {
  bookingId: string;
  facilityId: string;
  name: string;
  /** "Dziś 18:00–20:00 · 10 osób · na wyłączność" (prawdziwy dzień — poprawka prototypu). */
  sub: string;
  phase: GatePhase;
  pill: string;
  pillTone: Tone;
  pillColor: string;
  btn: GateButton;
  btnLabel: string;
  icon: "lock" | "check" | "stop";
  disabled: boolean;
  spinning: boolean;
  pulsing: boolean;
  title: string;
  text: string;
  /** Przycisk "Zadzwoń do obsługi". */
  offline: boolean;
}

/** Rezerwacja z grupy, której okno obejmuje teraz (dla unlock), a domyślnie pierwsza. */
export function gateBookingId(g: BookingGroup, nowMs: number): string {
  const hit = g.bookings.find(
    (b) => Date.parse(b.startAt) - QUARTER_MS <= nowMs && nowMs <= Date.parse(b.endAt) + QUARTER_MS,
  );
  return (hit ?? g.bookings[0]).id;
}

/** Faza furtki: stan maszyny ze store, a "idle" rozstrzygamy zegarem serwera względem okna ważności. */
export function gatePhase(state: ResidentState, data: ResidentData, nowMs = data.nowMs): GatePhase | null {
  const g = groupOf(state.ticketBookingId, data);
  if (!g) return null;
  if (state.gate.step !== "idle") return state.gate.step;
  if (g.status === "CANCELLED" || g.status === "EXPIRED") return "expired";
  const v = validityOf(g, data);
  if (nowMs < v.from) return "early";
  if (nowMs > v.until) return "expired";
  return "ready";
}

export function gateView(state: ResidentState, data: ResidentData, nowMs = data.nowMs): GateView | null {
  const g = groupOf(state.ticketBookingId, data);
  const phase = gatePhase(state, data, nowMs);
  // Jak w ticketView: bez katalogu nazwa obiektu byłaby zastępcza („Obiekt”).
  if (!g || !phase || !data.catalog) return null;
  const v = validityOf(g, data);
  const fromL = hhmm(new Date(v.from).toISOString());
  const untilL = hhmm(new Date(v.until).toISOString());
  const base = {
    bookingId: gateBookingId(g, nowMs),
    facilityId: g.facilityId,
    name: groupName(g, data),
    sub: `${dayWord(g.ymd, data.todayYmd)} ${rangeLabel(g.startAt, g.endAt)} · ${peopleLabel(g.partySize)} · na wyłączność`,
    phase,
    spinning: false,
    pulsing: false,
    offline: false,
  };
  const can = { pill: "Możesz wejść", ...pillTone("text") };
  switch (phase) {
    case "early":
      return { ...base, pill: "Nadchodząca", ...pillTone("text-2"), btn: "ghost", btnLabel: `Od ${fromL}`, icon: "lock", disabled: true, title: "Jeszcze za wcześnie", text: "Furtka zadziała 15 minut przed Twoją godziną." };
    case "ready":
      return { ...base, ...can, btn: "white", btnLabel: "Otwórz furtkę", icon: "lock", disabled: false, title: "Stań przy wejściu bocznym", text: `Dotknij, gdy jesteś przy furtce. Działa do ${untilL}.` };
    case "connecting":
      return { ...base, ...can, btn: "busy", btnLabel: "Łączę", icon: "lock", disabled: true, spinning: true, title: "Sprawdzam rezerwację", text: "To potrwa chwilę." };
    case "opening":
      return { ...base, ...can, btn: "busy", btnLabel: "Otwieram", icon: "lock", disabled: true, pulsing: true, title: "Polecenie wysłane", text: "Czekam na odpowiedź furtki." };
    case "acked":
      // ACK bez czujnika: impuls wysłany, ale nie wiemy, czy furtka puściła.
      return { ...base, ...can, btn: "white", btnLabel: "", icon: "check", disabled: false, title: "Furtka odebrała polecenie", text: "Pociągnij furtkę i wejdź. Jeśli nie ustąpi, dotknij ponownie." };
    case "open":
      return { ...base, ...can, btn: "white", btnLabel: "", icon: "check", disabled: false, title: "Furtka otwarta", text: "Czujnik potwierdził otwarcie. Wejdź i zamknij za sobą." };
    case "denied":
      return { ...base, pill: "Brak dostępu", ...pillTone("error"), btn: "denied", btnLabel: "Spróbuj ponownie", icon: "stop", disabled: false, title: "Nie mogę otworzyć", text: state.gate.reason ?? "Obiekt jest teraz zajęty przez szkołę. Twoja rezerwacja pozostaje ważna." };
    case "offline":
      return { ...base, ...can, btn: "offline", btnLabel: "Spróbuj ponownie", icon: "stop", disabled: false, offline: true, title: "Furtka nie odpowiada", text: "Urządzenie jest niedostępne. Obsługa obiektu wpuści Cię na miejscu." };
    case "expired":
      return { ...base, pill: "Zakończona", ...pillTone("text-2"), btn: "ghost", btnLabel: "Po czasie", icon: "lock", disabled: true, title: "Rezerwacja się skończyła", text: `Furtka działała do ${untilL}.` };
  }
}

function pillTone(t: Tone) {
  return { pillTone: t, pillColor: TONE_COLOR[t] };
}

/** Fazy, z których wolno nacisnąć przycisk furtki (prototyp: ready, denied, offline, acked). */
export const GATE_TAPPABLE: ReadonlySet<GatePhase> = new Set<GatePhase>(["ready", "denied", "offline", "acked", "open"]);

// =====================================================================================
// Arkusz i mapa
// =====================================================================================

/** Wysokości arkusza z prototypu (px na ekranie 390×844). */
export const SHEET_HEIGHTS = { home: 186, search: 724, results: 396, resultsExpanded: 520, facilityPreview: 96 } as const;

/**
 * Wysokość arkusza: liczba px albo "full" (100% kontenera, promień 0).
 * Pełny: obiekt po reveal, potwierdzenie, bilety, profil, bilet, furtka.
 */
export function sheetLayout(state: ResidentState): { height: number | "full"; full: boolean } {
  const s = state.screen;
  const full = s === "facility" ? state.reveal : s === "confirmed" || s === "tickets" || s === "profile" || s === "ticket" || s === "gate";
  if (full) return { height: "full", full: true };
  if (s === "search") return { height: SHEET_HEIGHTS.search, full: false };
  if (s === "results") return { height: state.resultsExpanded ? SHEET_HEIGHTS.resultsExpanded : SHEET_HEIGHTS.results, full: false };
  if (s === "facility") return { height: SHEET_HEIGHTS.facilityPreview, full: false };
  return { height: SHEET_HEIGHTS.home, full: false };
}

export interface MapPin {
  id: string;
  lat: number;
  lng: number;
  /** "home" = kropka + nazwa; "price" = pigułka z ceną; "facility" = biała pigułka z nazwą. */
  skin: "home" | "price" | "facility";
  label: string;
  /** Krótka nazwa obiektu — etykieta kropki na mapie (warstwa WebGL) niezależnie od ekranu. */
  name: string;
  selected: boolean;
  visible: boolean;
  /**
   * true = pinezka jako marker DOM (pigułka z ceną, obiekt na szczególe); false = kropka w warstwie WebGL.
   * Przy ~35 obiektach DOM-owe markery (każdy to osobna warstwa kompozytora przesuwana co klatkę kamery)
   * dławiłyby iPhone'a, więc DOM dostaje tylko to, co niesie tekst: najwyżej DOM_PIN_LIMIT cen + zaznaczony.
   */
  dom: boolean;
  /**
   * Kolejność pierwszeństwa pigułek, gdy na ekranie na siebie nachodzą (mniejsza = ważniejsza):
   * zaznaczony wynik −1, potem najbliższe. Przegrana pigułka staje się kropką WebGL (ResidentMap).
   */
  priority: number;
  /** aria-label: "Basen ZS 105, 1,3 km" */
  aria: string;
}

/** Ile najbliższych wyników dostaje pigułkę z ceną (reszta = kropki WebGL, nadal klikalne). */
export const DOM_PIN_LIMIT = 12;

/** Pinezki na mapie dla bieżącego ekranu (prototyp `pins`). */
export function mapPins(state: ResidentState, data: ResidentData, results?: ResultItem[]): MapPin[] {
  const s = state.screen;
  const detail = s === "facility" || s === "confirmed" || s === "ticket" || s === "gate";
  const list = s === "results" ? (results ?? resultsList(state, data)) : [];
  const inList = new Map(list.map((r) => [r.id, r]));
  const sel = s === "results" ? selectedResultId(state, list) : null;
  const focusId = detail ? (s === "ticket" || s === "gate" ? (groupOf(state.ticketBookingId, data)?.facilityId ?? null) : state.facilityId) : null;
  // Pigułki dla najbliższych wyników (po odległości, nie po rankingu — bliskie leżą w kadrze i się nie nakładają).
  const nearest = list
    .map((r) => data.facilityById.get(r.id))
    .filter((f): f is FacilityView => Boolean(f?.coords))
    .sort((a, b) => a.distanceM - b.distanceM || a.id.localeCompare(b.id))
    .map((f) => f.id);
  const rank = new Map(nearest.map((id, i) => [id, i]));
  const domIds = new Set(nearest.slice(0, DOM_PIN_LIMIT));
  return data.facilities
    .filter((f) => f.coords)
    .map((f) => {
      let skin: MapPin["skin"] = "home";
      let label = f.name;
      let visible = s === "home";
      let dom = false;
      if (s === "results") {
        skin = "price";
        const r = inList.get(f.id);
        label = r?.price ?? "";
        visible = Boolean(r);
        dom = visible && (domIds.has(f.id) || f.id === sel);
      }
      if (detail) {
        skin = "facility";
        visible = f.id === focusId;
        dom = visible;
      }
      return {
        id: f.id,
        lat: f.coords!.lat,
        lng: f.coords!.lng,
        skin,
        label,
        name: f.name,
        selected: s === "results" ? f.id === sel : detail && f.id === focusId,
        visible,
        dom,
        priority: f.id === sel || (detail && f.id === focusId) ? -1 : (rank.get(f.id) ?? Number.MAX_SAFE_INTEGER),
        aria: `${f.name}, ${f.distLabel}`,
      };
    });
}
