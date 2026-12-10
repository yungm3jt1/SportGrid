/**
 * Statyczny katalog demo: szkoły, obiekty, strefy, zasoby, urządzenia, grupy.
 * WSZYSTKO FIKCYJNE: nazwy szkół, adresy, ceny, harmonogramy. Nie odzwierciedla danych MOSiR ani szkół.
 */
import type { SchoolRules, Sport } from "@/lib/contracts/domain";

export interface SchoolDef {
  id: string;
  name: string;
  shortName: string;
  district: string;
  addressLabel: string;
  rules: SchoolRules;
  /** Koniec lekcji (dni robocze) — blok SCHOOL od 07:30 do tej godziny */
  lessonsEnd: string;
  /** Stałe chronione zajęcia szkolne w oknie MOSiR: dzień tygodnia (1=pn), od, do, powód */
  protectedSlots: { weekday: number; from: string; to: string; reason: string; resourceId: string }[];
}

export const SCHOOLS: SchoolDef[] = [
  {
    id: "school-01",
    name: "Szkoła Podstawowa nr 101 (fikcyjna, demo)",
    shortName: "SP 101",
    district: "Dzielnica Północna (fikc.)",
    addressLabel: "ul. Przykładowa 1 (adres fikcyjny)",
    rules: {
      weekdayFrom: "16:00",
      weekdayTo: "21:00",
      weekendFrom: "09:00",
      weekendTo: "19:00",
      minNoticeHours: 2,
      closedDuringHolidays: false,
      notes: "Orlik otwarty także w weekendy. Wejście wyłącznie bramą od strony parkingu.",
    },
    lessonsEnd: "15:00",
    protectedSlots: [{ weekday: 2, from: "16:00", to: "17:00", reason: "SKS — piłka nożna (zajęcia szkolne)", resourceId: "pitch-01-full" }],
  },
  {
    id: "school-02",
    name: "Szkoła Podstawowa nr 102 (fikcyjna, demo)",
    shortName: "SP 102",
    district: "Dzielnica Wschodnia (fikc.)",
    addressLabel: "ul. Testowa 12 (adres fikcyjny)",
    rules: {
      weekdayFrom: "16:30",
      weekdayTo: "21:30",
      weekendFrom: "10:00",
      weekendTo: "18:00",
      minNoticeHours: 4,
      closedDuringHolidays: true,
      notes: "W święta i dni wolne obiekt zamknięty.",
    },
    lessonsEnd: "15:30",
    protectedSlots: [],
  },
  {
    id: "school-03",
    name: "Liceum Ogólnokształcące nr 103 (fikcyjne, demo)",
    shortName: "LO 103",
    district: "Śródmieście (fikc.)",
    addressLabel: "ul. Wzorcowa 3 (adres fikcyjny)",
    rules: {
      weekdayFrom: "17:00",
      weekdayTo: "22:00",
      weekendFrom: null,
      weekendTo: null,
      minNoticeHours: 24,
      closedDuringHolidays: true,
      notes: "Sala tylko dla zarejestrowanych grup. Rezerwacja z wyprzedzeniem min. 24 h. Weekendy zamknięte.",
    },
    lessonsEnd: "16:15",
    protectedSlots: [{ weekday: 4, from: "17:00", to: "18:30", reason: "Trening drużyny szkolnej (siatkówka)", resourceId: "hall-01-main" }],
  },
  {
    id: "school-04",
    name: "Szkoła Podstawowa nr 104 (fikcyjna, demo)",
    shortName: "SP 104",
    district: "Dzielnica Zachodnia (fikc.)",
    addressLabel: "ul. Demo 44 (adres fikcyjny)",
    rules: {
      weekdayFrom: "15:30",
      weekdayTo: "21:30",
      weekendFrom: "09:00",
      weekendTo: "15:00",
      minNoticeHours: 1,
      closedDuringHolidays: false,
      notes: "Udostępniana sala główna i sala fitness. Wejście boczne, bez dostępu do korytarzy szkoły.",
    },
    lessonsEnd: "15:00",
    protectedSlots: [{ weekday: 3, from: "15:30", to: "17:30", reason: "Zajęcia korekcyjne (szkoła)", resourceId: "hall-02-main" }],
  },
  {
    id: "school-05",
    name: "Zespół Szkół nr 105 z basenem (fikcyjny, demo)",
    shortName: "ZS 105",
    district: "Dzielnica Południowa (fikc.)",
    addressLabel: "ul. Basenowa 5 (adres fikcyjny)",
    rules: {
      weekdayFrom: "16:00",
      weekdayTo: "20:00",
      weekendFrom: "08:00",
      weekendTo: "14:00",
      minNoticeHours: 2,
      closedDuringHolidays: true,
      notes: "Basen wymaga ratownika — sesje tylko w godzinach dyżuru. Przerwa techniczna 15 min między sesjami.",
    },
    lessonsEnd: "15:00",
    protectedSlots: [{ weekday: 5, from: "16:00", to: "17:00", reason: "Nauka pływania klas III (szkoła)", resourceId: "pool-01-session" }],
  },
];

export interface ZoneDef {
  id: string;
  name: string;
}

export interface ResourceDef {
  id: string;
  name: string;
  mode: "EXCLUSIVE" | "CAPACITY";
  capacity: number;
  priceGrossGrosze: number;
  durationMinutes: number;
  requiredZoneIds: string[];
  sports: Sport[];
  /** bazowa popularność (prawdopodobieństwo zajęcia slotu) */
  popularity: number;
}

export interface FacilityDef {
  id: string;
  schoolId: string;
  name: string;
  kind: "PITCH" | "HALL" | "POOL";
  addressLabel: string;
  lat: number;
  lng: number;
  maxPeople: number;
  requiresStaff: boolean;
  bufferMinutes: number;
  bookingMode: "INSTANT" | "GROUPS_ONLY";
  accessibility: Record<string, boolean | string>;
  zones: ZoneDef[];
  resources: ResourceDef[];
}

const z = (fac: string, list: [string, string][]): ZoneDef[] => list.map(([k, name]) => ({ id: `${fac}-z-${k}`, name }));

export const FACILITIES: FacilityDef[] = [
  {
    id: "pitch-01",
    schoolId: "school-01",
    name: "Orlik „Północ” przy SP 101 (demo)",
    kind: "PITCH",
    addressLabel: "ul. Przykładowa 1 (adres fikcyjny)",
    lat: 51.27,
    lng: 22.54,
    maxPeople: 22,
    requiresStaff: false,
    bufferMinutes: 0,
    bookingMode: "INSTANT",
    accessibility: { stepFreeAccess: true, accessibleToilet: false, notes: "Brama na poziomie chodnika" },
    zones: z("pitch-01", [["gate", "Brama wejściowa"], ["lockers", "Kontener szatni"], ["field", "Boisko"]]),
    resources: [
      {
        id: "pitch-01-full",
        name: "Boisko piłkarskie (całe)",
        mode: "EXCLUSIVE",
        capacity: 22,
        priceGrossGrosze: 0,
        durationMinutes: 60,
        requiredZoneIds: ["pitch-01-z-gate", "pitch-01-z-lockers", "pitch-01-z-field"],
        sports: ["FOOTBALL"],
        popularity: 0.72,
      },
    ],
  },
  {
    id: "pitch-02",
    schoolId: "school-02",
    name: "Orlik „Wschód” przy SP 102 (demo)",
    kind: "PITCH",
    addressLabel: "ul. Testowa 12 (adres fikcyjny)",
    lat: 51.24,
    lng: 22.6,
    maxPeople: 22,
    requiresStaff: false,
    bufferMinutes: 0,
    bookingMode: "INSTANT",
    accessibility: { stepFreeAccess: false, accessibleToilet: false, notes: "Wejście po schodach (3 stopnie)" },
    zones: z("pitch-02", [["gate", "Brama wejściowa"], ["lockers", "Szatnia"], ["field", "Boisko"]]),
    resources: [
      {
        id: "pitch-02-full",
        name: "Boisko wielofunkcyjne (całe)",
        mode: "EXCLUSIVE",
        capacity: 22,
        priceGrossGrosze: 6000,
        durationMinutes: 60,
        requiredZoneIds: ["pitch-02-z-gate", "pitch-02-z-lockers", "pitch-02-z-field"],
        sports: ["FOOTBALL", "BASKETBALL"],
        popularity: 0.55,
      },
    ],
  },
  {
    id: "hall-01",
    schoolId: "school-03",
    name: "Sala gimnastyczna LO 103 (demo)",
    kind: "HALL",
    addressLabel: "ul. Wzorcowa 3 (adres fikcyjny)",
    lat: 51.25,
    lng: 22.56,
    maxPeople: 30,
    requiresStaff: false,
    bufferMinutes: 15,
    bookingMode: "GROUPS_ONLY",
    accessibility: { stepFreeAccess: true, accessibleToilet: true, elevator: false, notes: "Podjazd przy wejściu bocznym" },
    zones: z("hall-01", [["entrance", "Wejście boczne do sali"], ["lockers", "Szatnia"], ["hall", "Sala"]]),
    resources: [
      {
        id: "hall-01-main",
        name: "Sala pełnowymiarowa",
        mode: "EXCLUSIVE",
        capacity: 30,
        priceGrossGrosze: 15000,
        durationMinutes: 90,
        requiredZoneIds: ["hall-01-z-entrance", "hall-01-z-lockers", "hall-01-z-hall"],
        sports: ["FUTSAL", "BASKETBALL", "VOLLEYBALL", "BADMINTON"],
        popularity: 0.6,
      },
    ],
  },
  {
    id: "hall-02",
    schoolId: "school-04",
    name: "Sala gimnastyczna SP 104 (demo)",
    kind: "HALL",
    addressLabel: "ul. Demo 44 (adres fikcyjny)",
    lat: 51.23,
    lng: 22.52,
    maxPeople: 24,
    requiresStaff: false,
    bufferMinutes: 0,
    bookingMode: "INSTANT",
    accessibility: { stepFreeAccess: true, accessibleToilet: true, elevator: true, notes: "Pełna dostępność" },
    zones: z("hall-02", [["entrance", "Wejście boczne"], ["lockers", "Szatnia"], ["hall", "Sala główna"], ["fitness", "Sala fitness"]]),
    resources: [
      {
        id: "hall-02-main",
        name: "Sala główna",
        mode: "EXCLUSIVE",
        capacity: 24,
        priceGrossGrosze: 10000,
        durationMinutes: 60,
        requiredZoneIds: ["hall-02-z-entrance", "hall-02-z-lockers", "hall-02-z-hall"],
        sports: ["VOLLEYBALL", "BASKETBALL", "BADMINTON", "FUTSAL"],
        popularity: 0.62,
      },
      {
        id: "hall-02-fitness",
        name: "Sala fitness (mała)",
        mode: "EXCLUSIVE",
        capacity: 12,
        priceGrossGrosze: 4000,
        durationMinutes: 60,
        requiredZoneIds: ["hall-02-z-entrance", "hall-02-z-lockers", "hall-02-z-fitness"],
        sports: ["FITNESS"],
        popularity: 0.4,
      },
    ],
  },
  {
    id: "pool-01",
    schoolId: "school-05",
    name: "Basen szkolny ZS 105 (demo)",
    kind: "POOL",
    addressLabel: "ul. Basenowa 5 (adres fikcyjny)",
    lat: 51.21,
    lng: 22.55,
    maxPeople: 24,
    requiresStaff: true,
    bufferMinutes: 15,
    bookingMode: "INSTANT",
    accessibility: { stepFreeAccess: true, accessibleToilet: true, poolLift: false, notes: "Brak podnośnika do wody" },
    zones: z("pool-01", [["entrance", "Wejście (kołowrót)"], ["lockers", "Szatnie i szafki"], ["deck", "Hala basenowa"]]),
    resources: [
      {
        id: "pool-01-session",
        name: "Sesja pływania (4 tory, ratownik)",
        mode: "CAPACITY",
        capacity: 24,
        priceGrossGrosze: 1200,
        durationMinutes: 45,
        requiredZoneIds: ["pool-01-z-entrance", "pool-01-z-lockers", "pool-01-z-deck"],
        sports: ["SWIMMING"],
        popularity: 0.65,
      },
    ],
  },
];

export interface DeviceDef {
  id: string;
  facilityId: string;
  zoneId: string;
  name: string;
  kind: "LOCK" | "GATE" | "TURNSTILE" | "LIGHT" | "SENSOR";
  adapter: "VIRTUAL" | "HTTP_POLL";
  capabilities: string[];
  batteryPercent: number | null;
  simulatedFault: string | null;
  firmwareVersion: string;
}

export const DEVICES: DeviceDef[] = [
  { id: "dev-pitch-01-gate", facilityId: "pitch-01", zoneId: "pitch-01-z-gate", name: "Zamek bramy Orlika (mock)", kind: "GATE", adapter: "VIRTUAL", capabilities: ["UNLOCK"], batteryPercent: null, simulatedFault: null, firmwareVersion: "virtual-1.0" },
  { id: "dev-pitch-02-gate", facilityId: "pitch-02", zoneId: "pitch-02-z-gate", name: "Zamek bramy Orlika (mock)", kind: "GATE", adapter: "VIRTUAL", capabilities: ["UNLOCK"], batteryPercent: null, simulatedFault: null, firmwareVersion: "virtual-1.0" },
  { id: "dev-hall-01-entrance", facilityId: "hall-01", zoneId: "hall-01-z-entrance", name: "SmartGate ESP32 / symulator — wejście boczne", kind: "LOCK", adapter: "HTTP_POLL", capabilities: ["UNLOCK", "DOOR_SENSOR"], batteryPercent: null, simulatedFault: null, firmwareVersion: "n/a" },
  { id: "dev-hall-01-lights", facilityId: "hall-01", zoneId: "hall-01-z-hall", name: "Oświetlenie sali (mock)", kind: "LIGHT", adapter: "VIRTUAL", capabilities: ["LIGHT"], batteryPercent: null, simulatedFault: null, firmwareVersion: "virtual-1.0" },
  { id: "dev-hall-02-entrance", facilityId: "hall-02", zoneId: "hall-02-z-entrance", name: "Zamek wejścia bocznego (mock)", kind: "LOCK", adapter: "VIRTUAL", capabilities: ["UNLOCK", "DOOR_SENSOR"], batteryPercent: 14, simulatedFault: null, firmwareVersion: "virtual-1.0" },
  { id: "dev-hall-02-fitness", facilityId: "hall-02", zoneId: "hall-02-z-fitness", name: "Zamek sali fitness (mock)", kind: "LOCK", adapter: "VIRTUAL", capabilities: ["UNLOCK", "DOOR_SENSOR"], batteryPercent: 76, simulatedFault: null, firmwareVersion: "virtual-1.0" },
  { id: "dev-pool-01-turnstile", facilityId: "pool-01", zoneId: "pool-01-z-entrance", name: "Kołowrót basenu (mock) — AWARIA", kind: "TURNSTILE", adapter: "VIRTUAL", capabilities: ["UNLOCK"], batteryPercent: null, simulatedFault: "POWER_LOSS", firmwareVersion: "virtual-1.0" },
  { id: "dev-pool-01-counter", facilityId: "pool-01", zoneId: "pool-01-z-entrance", name: "Licznik wejść/wyjść (kamera, anonimowy)", kind: "SENSOR", adapter: "HTTP_POLL", capabilities: ["COUNT"], batteryPercent: null, simulatedFault: null, firmwareVersion: "n/a" },
];

export interface GroupDef {
  id: string;
  name: string;
  sport: Sport;
  size: number;
}

export const GROUPS: GroupDef[] = [
  { id: "grp-01", name: "Futsal Wieczorem (demo)", sport: "FUTSAL", size: 10 },
  { id: "grp-02", name: "Amatorska Liga Podwórkowa (demo)", sport: "FOOTBALL", size: 14 },
  { id: "grp-03", name: "Orły Osiedlowe (demo)", sport: "FOOTBALL", size: 16 },
  { id: "grp-04", name: "Siatkarki 40+ (demo)", sport: "VOLLEYBALL", size: 12 },
  { id: "grp-05", name: "Kosz po Pracy (demo)", sport: "BASKETBALL", size: 10 },
  { id: "grp-06", name: "Rodzinne Pływanie (demo)", sport: "SWIMMING", size: 8 },
  { id: "grp-07", name: "Badminton Klub Sąsiedzki (demo)", sport: "BADMINTON", size: 6 },
  { id: "grp-08", name: "Zdrowy Kręgosłup — fitness (demo)", sport: "FITNESS", size: 10 },
  { id: "grp-09", name: "Oldboje FC (demo)", sport: "FOOTBALL", size: 18 },
  { id: "grp-10", name: "Studenci Siatkówka (demo)", sport: "VOLLEYBALL", size: 14 },
  { id: "grp-11", name: "Futsal Rodziców (demo)", sport: "FUTSAL", size: 12 },
  { id: "grp-12", name: "Streetball Team (demo)", sport: "BASKETBALL", size: 8 },
  { id: "grp-13", name: "Klub Seniora — pływanie (demo)", sport: "SWIMMING", size: 10 },
  { id: "grp-14", name: "Piłka dla Każdego (demo)", sport: "FOOTBALL", size: 12 },
  { id: "grp-15", name: "Pilates Wieczorny (demo)", sport: "FITNESS", size: 8 },
  { id: "grp-16", name: "Siatka Mieszana (demo)", sport: "VOLLEYBALL", size: 12 },
  { id: "grp-17", name: "Futsal Juniorzy+Rodzice (demo)", sport: "FUTSAL", size: 14 },
  { id: "grp-18", name: "Badminton Poranny (demo)", sport: "BADMINTON", size: 4 },
  { id: "grp-19", name: "Koszykówka Kobiet (demo)", sport: "BASKETBALL", size: 10 },
  { id: "grp-20", name: "Drużyna Firmowa (demo)", sport: "FOOTBALL", size: 20 },
];

export const FIRST_NAMES = [
  "Anna", "Piotr", "Katarzyna", "Tomasz", "Magdalena", "Michał", "Agnieszka", "Paweł", "Joanna", "Krzysztof",
  "Aleksandra", "Marcin", "Monika", "Jakub", "Ewa", "Łukasz", "Karolina", "Adam", "Natalia", "Mateusz",
  "Zofia", "Bartosz", "Julia", "Kamil", "Marta", "Wojciech", "Dorota", "Grzegorz", "Alicja", "Szymon",
];
export const LAST_INITIALS = ["K.", "N.", "W.", "Z.", "M.", "L.", "S.", "D.", "P.", "J.", "B.", "C.", "G.", "R.", "T."];

/** Dni wolne od zajęć w okresie danych (stałe, ogólne święta) — MM-DD */
export const HOLIDAYS = ["11-01", "11-11", "12-24", "12-25", "12-26", "01-01", "01-06"];
