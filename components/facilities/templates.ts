import type { BookingMode, DeviceKind, FacilityKind, ResourceMode } from "@/lib/client";

/** Stan formularza kreatora (wartości w jednostkach przyjaznych operatorowi: zł, godziny HH:MM). */
export interface ZoneDraft {
  key: string;
  name: string;
}
export interface ResourceDraft {
  key: string;
  name: string;
  mode: ResourceMode;
  capacity: number;
  durationMinutes: number;
  priceZl: number;
  sports: string[];
  zoneKeys: string[];
}
export interface WindowDraft {
  key: string;
  weekdays: number[];
  from: string;
  to: string;
}
export interface ProtectedDraft {
  key: string;
  weekdays: number[];
  from: string;
  to: string;
  reason: string;
}
export interface DeviceDraft {
  key: string;
  zoneKey: string;
  name: string;
  kind: DeviceKind;
  adapter: "VIRTUAL" | "HTTP_POLL";
  doorSensor: boolean;
}

export interface FacilityDraft {
  template: TemplateId;
  kind: FacilityKind;
  schoolId: string;
  name: string;
  addressLabel: string;
  bookingMode: BookingMode;
  maxPeople: number;
  bufferMinutes: number;
  requiresStaff: boolean;
  stepFreeAccess: boolean;
  accessibleToilet: boolean;
  zones: ZoneDraft[];
  resources: ResourceDraft[];
  windows: WindowDraft[];
  protectedPeriods: ProtectedDraft[];
  devices: DeviceDraft[];
  activate: boolean;
}

export type TemplateId = "PITCH" | "HALL" | "POOL" | "OTHER";

let n = 0;
export const key = (p: string) => `${p}-${Date.now().toString(36)}-${(n++).toString(36)}`;

export const WEEKDAYS = [
  { value: 1, short: "Pn", label: "Poniedziałek" },
  { value: 2, short: "Wt", label: "Wtorek" },
  { value: 3, short: "Śr", label: "Środa" },
  { value: 4, short: "Cz", label: "Czwartek" },
  { value: 5, short: "Pt", label: "Piątek" },
  { value: 6, short: "So", label: "Sobota" },
  { value: 7, short: "Nd", label: "Niedziela" },
];

export interface TemplateInfo {
  id: TemplateId;
  title: string;
  summary: string;
  /** czym ten typ różni się od pozostałych — pokazywane przy wyborze */
  traits: string[];
}

export const TEMPLATES: TemplateInfo[] = [
  {
    id: "PITCH",
    title: "Orlik",
    summary: "Boisko rezerwowane w całości przez jedną grupę.",
    traits: ["1 zasób na wyłączność", "slot 60 min, bez przerw", "brama + szatnia", "bez obowiązkowego nadzoru"],
  },
  {
    id: "HALL",
    title: "Sala gimnastyczna",
    summary: "Kilka niezależnych sal rezerwowanych osobno, wejście bez dostępu do szkoły.",
    traits: ["2 zasoby na wyłączność (sala główna + mała)", "przerwa 15 min na zmianę grup", "chronione zajęcia SKS", "wejście boczne, szatnia"],
  },
  {
    id: "POOL",
    title: "Basen szkolny",
    summary: "Tory sprzedawane na miejsca — wiele osób w jednej sesji, tylko przy ratowniku.",
    traits: ["tory na miejsca (pojemność)", "cena za osobę, sesja 45 min", "wymagany ratownik", "kołowrót + licznik wejść"],
  },
  {
    id: "OTHER",
    title: "Inny obiekt",
    summary: "Dowolna infrastruktura: kort, ścianka, siłownia plenerowa.",
    traits: ["dowolne zasoby i tryby", "własne kody dyscyplin", "pełna konfiguracja ręczna"],
  },
];

export function templateDraft(id: TemplateId, schoolId: string): FacilityDraft {
  const base = {
    template: id,
    schoolId,
    addressLabel: "",
    bookingMode: "INSTANT" as BookingMode,
    stepFreeAccess: true,
    accessibleToilet: false,
    activate: true,
    protectedPeriods: [] as ProtectedDraft[],
  };
  if (id === "PITCH") {
    const gate = { key: key("z"), name: "Brama wejściowa" };
    const lockers = { key: key("z"), name: "Szatnia" };
    const field = { key: key("z"), name: "Boisko" };
    return {
      ...base,
      kind: "PITCH",
      name: "Orlik przy szkole (demo)",
      maxPeople: 22,
      bufferMinutes: 0,
      requiresStaff: false,
      zones: [gate, lockers, field],
      resources: [{ key: key("r"), name: "Boisko piłkarskie", mode: "EXCLUSIVE", capacity: 22, durationMinutes: 60, priceZl: 0, sports: ["FOOTBALL"], zoneKeys: [gate.key, lockers.key, field.key] }],
      windows: [
        { key: key("w"), weekdays: [1, 2, 3, 4, 5], from: "16:00", to: "21:00" },
        { key: key("w"), weekdays: [6, 7], from: "09:00", to: "19:00" },
      ],
      devices: [{ key: key("d"), zoneKey: gate.key, name: "Zamek bramy", kind: "GATE", adapter: "VIRTUAL", doorSensor: false }],
    };
  }
  if (id === "HALL") {
    const entry = { key: key("z"), name: "Wejście boczne" };
    const lockers = { key: key("z"), name: "Szatnia" };
    const main = { key: key("z"), name: "Sala główna" };
    const small = { key: key("z"), name: "Sala mała" };
    return {
      ...base,
      kind: "HALL",
      name: "Sala gimnastyczna (demo)",
      maxPeople: 30,
      bufferMinutes: 15,
      requiresStaff: false,
      accessibleToilet: true,
      zones: [entry, lockers, main, small],
      resources: [
        { key: key("r"), name: "Sala główna", mode: "EXCLUSIVE", capacity: 30, durationMinutes: 60, priceZl: 100, sports: ["VOLLEYBALL", "BASKETBALL", "FUTSAL"], zoneKeys: [entry.key, lockers.key, main.key] },
        { key: key("r"), name: "Sala mała", mode: "EXCLUSIVE", capacity: 12, durationMinutes: 60, priceZl: 40, sports: ["FITNESS", "BADMINTON"], zoneKeys: [entry.key, lockers.key, small.key] },
      ],
      windows: [
        { key: key("w"), weekdays: [1, 2, 3, 4, 5], from: "15:30", to: "21:30" },
        { key: key("w"), weekdays: [6], from: "09:00", to: "15:00" },
      ],
      protectedPeriods: [{ key: key("p"), weekdays: [2, 4], from: "15:30", to: "16:30", reason: "SKS — zajęcia szkolne" }],
      devices: [{ key: key("d"), zoneKey: entry.key, name: "Zamek wejścia bocznego", kind: "LOCK", adapter: "VIRTUAL", doorSensor: true }],
    };
  }
  if (id === "POOL") {
    const entry = { key: key("z"), name: "Wejście (kołowrót)" };
    const lockers = { key: key("z"), name: "Szatnie i szafki" };
    const deck = { key: key("z"), name: "Hala basenowa" };
    return {
      ...base,
      kind: "POOL",
      name: "Basen szkolny (demo)",
      maxPeople: 24,
      bufferMinutes: 15,
      requiresStaff: true,
      accessibleToilet: true,
      zones: [entry, lockers, deck],
      resources: [
        { key: key("r"), name: "Tor 1", mode: "CAPACITY", capacity: 6, durationMinutes: 45, priceZl: 12, sports: ["SWIMMING"], zoneKeys: [entry.key, lockers.key, deck.key] },
        { key: key("r"), name: "Tor 2", mode: "CAPACITY", capacity: 6, durationMinutes: 45, priceZl: 12, sports: ["SWIMMING"], zoneKeys: [entry.key, lockers.key, deck.key] },
        { key: key("r"), name: "Tor 3 (nauka pływania)", mode: "CAPACITY", capacity: 8, durationMinutes: 45, priceZl: 15, sports: ["SWIMMING"], zoneKeys: [entry.key, lockers.key, deck.key] },
      ],
      windows: [
        { key: key("w"), weekdays: [1, 2, 3, 4, 5], from: "16:00", to: "20:00" },
        { key: key("w"), weekdays: [6], from: "08:00", to: "14:00" },
      ],
      devices: [
        { key: key("d"), zoneKey: entry.key, name: "Kołowrót", kind: "TURNSTILE", adapter: "VIRTUAL", doorSensor: false },
        { key: key("d"), zoneKey: entry.key, name: "Licznik wejść (anonimowy)", kind: "SENSOR", adapter: "HTTP_POLL", doorSensor: false },
      ],
    };
  }
  const entry = { key: key("z"), name: "Wejście" };
  return {
    ...base,
    kind: "OTHER",
    name: "",
    maxPeople: 8,
    bufferMinutes: 0,
    requiresStaff: false,
    zones: [entry],
    resources: [{ key: key("r"), name: "Kort 1", mode: "EXCLUSIVE", capacity: 4, durationMinutes: 60, priceZl: 30, sports: ["TENNIS"], zoneKeys: [entry.key] }],
    windows: [{ key: key("w"), weekdays: [1, 2, 3, 4, 5], from: "16:00", to: "21:00" }],
    devices: [],
  };
}

/** Walidacja kroku — komunikaty po polsku, zgodne z regułami kontraktu v0.3 (serwer i tak waliduje). */
export function validate(d: FacilityDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.schoolId) e.schoolId = "Wybierz szkołę-gospodarza.";
  if (d.name.trim().length < 3) e.name = "Nazwa musi mieć co najmniej 3 znaki.";
  if (d.addressLabel.trim().length < 3) e.addressLabel = "Podaj adres (min. 3 znaki).";
  if (d.maxPeople < 1) e.maxPeople = "Limit osób musi być dodatni.";
  if (!d.zones.length) e.zones = "Dodaj co najmniej jedną strefę dostępu.";
  if (d.zones.some((z) => z.name.trim().length < 2)) e.zones = "Każda strefa potrzebuje nazwy (min. 2 znaki).";
  else if (new Set(d.zones.map((z) => z.name.trim().toLowerCase())).size !== d.zones.length) e.zones = "Nazwy stref muszą być różne.";
  if (!d.resources.length) e.resources = "Dodaj co najmniej jeden zasób do rezerwacji.";
  for (const r of d.resources) {
    if (r.name.trim().length < 2) e.resources = "Każdy zasób potrzebuje nazwy.";
    else if (r.capacity > d.maxPeople) e.resources = `„${r.name}”: pojemność ${r.capacity} przekracza limit obiektu (${d.maxPeople}).`;
    else if (!r.zoneKeys.length) e.resources = `„${r.name}”: wybierz strefy, które otwiera bilet.`;
    else if (!r.sports.length) e.resources = `„${r.name}”: wybierz co najmniej jedną dyscyplinę.`;
    else if (r.durationMinutes < 15 || r.durationMinutes > 240) e.resources = `„${r.name}”: długość slotu 15–240 min.`;
  }
  if (!d.windows.length) e.windows = "Ustaw co najmniej jedno okno udostępnienia.";
  for (const w of d.windows) if (!w.weekdays.length || w.from >= w.to) e.windows = "Każde okno potrzebuje dni tygodnia i godziny końca po początku.";
  for (const p of d.protectedPeriods) if (!p.weekdays.length || p.from >= p.to || p.reason.trim().length < 3) e.protectedPeriods = "Uzupełnij dni, godziny i powód każdego okresu chronionego.";
  for (const dev of d.devices) if (dev.name.trim().length < 2 || !d.zones.some((z) => z.key === dev.zoneKey)) e.devices = "Każde urządzenie potrzebuje nazwy i strefy.";
  return e;
}
