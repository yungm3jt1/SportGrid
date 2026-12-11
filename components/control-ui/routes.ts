// Mapa tras SPORTGRID CONTROL: klucze ekranów prototypu (route:'cc' …) ↔ prawdziwe ścieżki Next pod /operator.

export const BASE = "/operator";

/** Ekrany prototypu. */
export type ScreenKey =
  | "cc"
  | "facilities"
  | "facility"
  | "wizard"
  | "devices"
  | "device"
  | "automations"
  | "builder"
  | "alerts"
  | "finance"
  | "optimization"
  | "occupancy"
  | "incidents"
  | "maintenance"
  | "integrations"
  | "users"
  | "settings";

export type FacTab = "overview" | "telemetry" | "devices" | "automations" | "finance" | "occupancy" | "maint" | "settings";
export const FAC_TABS: readonly (readonly [FacTab, string])[] = [
  ["overview", "Przegląd"],
  ["telemetry", "Telemetria"],
  ["devices", "Urządzenia"],
  ["automations", "Automatyzacje"],
  ["finance", "Finanse"],
  ["occupancy", "Obłożenie"],
  ["maint", "Utrzymanie"],
  ["settings", "Ustawienia"],
];

const enc = encodeURIComponent;

/** Budowanie adresów — jedyne miejsce, które zna kształt URL. */
export const href = {
  cc: () => BASE,
  facilities: () => `${BASE}/facilities`,
  facility: (id: string, tab?: FacTab) => `${BASE}/facilities/${enc(id)}${tab && tab !== "overview" ? `?tab=${tab}` : ""}`,
  facilityPhotos: (id: string) => `${BASE}/facilities/${enc(id)}/photos`,
  wizard: () => `${BASE}/facilities/new`,
  /** prawdziwy kreator obiektu pilotażowego (zapis przez /api/v1/admin/*) */
  pilotWizard: () => `${BASE}/facilities/pilot`,
  devices: () => `${BASE}/devices`,
  device: (id: string) => `${BASE}/devices/${enc(id)}`,
  registerEsp32: () => `${BASE}/devices/register`,
  automations: () => `${BASE}/automations`,
  builder: () => `${BASE}/automations/new`,
  alerts: () => `${BASE}/alerts`,
  finance: () => `${BASE}/finance`,
  optimization: () => `${BASE}/optimization`,
  occupancy: () => `${BASE}/occupancy`,
  incidents: () => `${BASE}/incidents`,
  maintenance: () => `${BASE}/maintenance`,
  integrations: () => `${BASE}/integrations`,
  users: () => `${BASE}/users`,
  settings: () => `${BASE}/settings`,
  /** dotychczasowe trasy z realnymi funkcjami (zostają; linkują do nich komponenty współdzielone) */
  allocation: () => `${BASE}/allocation`,
  schedule: () => `${BASE}/schedule`,
  report: () => `${BASE}/report`,
} as const;

/** Ekran prototypu dla ścieżki (do breadcrumbs i podświetlenia nawigacji). */
export function screenOf(pathname: string): { key: ScreenKey; id?: string } {
  const p = pathname.replace(/\/+$/, "");
  const rest = p.startsWith(BASE) ? p.slice(BASE.length) : p;
  const seg = rest.split("/").filter(Boolean).map((s) => decodeURIComponent(s));
  const [a, b] = seg;
  switch (a) {
    case undefined:
      return { key: "cc" };
    case "facilities":
      if (!b) return { key: "facilities" };
      if (b === "new" || b === "pilot") return { key: "wizard", id: b };
      return { key: "facility", id: b };
    case "devices":
      if (!b) return { key: "devices" };
      if (b === "register") return { key: "devices", id: b };
      return { key: "device", id: b };
    case "automations":
      return b === "new" ? { key: "builder" } : { key: "automations" };
    case "alerts":
      return { key: "alerts" };
    case "finance":
    case "report":
      return { key: "finance" };
    case "optimization":
    case "allocation":
      return { key: "optimization" };
    case "occupancy":
    case "schedule":
      return { key: "occupancy" };
    case "incidents":
      return { key: "incidents" };
    case "maintenance":
      return { key: "maintenance" };
    case "integrations":
      return { key: "integrations" };
    case "users":
      return { key: "users" };
    case "settings":
      return { key: "settings" };
    default:
      return { key: "cc" };
  }
}

/** Tytuł w breadcrumbs (titles w prototypie). */
export const TITLES: Record<ScreenKey, string> = {
  cc: "Centrum dowodzenia",
  facilities: "Obiekty",
  facility: "Obiekty",
  wizard: "Obiekty",
  devices: "Urządzenia",
  device: "Urządzenia",
  automations: "Automatyzacje",
  builder: "Automatyzacje",
  alerts: "Alerty",
  finance: "Finanse i oszczędności",
  optimization: "Optymalizacja",
  occupancy: "Obłożenie i rezerwacje",
  incidents: "Awarie i zgłoszenia",
  maintenance: "Przeglądy i gwarancje",
  integrations: "Integracje",
  users: "Użytkownicy",
  settings: "Ustawienia",
};

/** Ścieżki ikon nawigacji (viewBox 0 0 24 24, stroke) — dosłownie z projektu. */
export const ICONS = {
  cc: "M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z",
  fac: "M3 21h18M5 21V8l7-4 7 4v13M9 21v-5h6v5M9 11h.01M15 11h.01",
  dev: "M7 7h10v10H7zM10 2v3M14 2v3M10 19v3M14 19v3M2 10h3M2 14h3M19 10h3M19 14h3",
  auto: "M13 2 4 14h7l-1 8 9-12h-7z",
  al: "M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0",
  fin: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  opt: "M3 17l6-6 4 4 8-8M15 7h6v6",
  occ: "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4",
  inc: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z",
  mnt: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4",
  int: "M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4",
  usr: "M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M21 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  set: "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6",
} as const;
export type IconKey = keyof typeof ICONS;

export type BadgeKey = "alerts" | "opps" | "tickets";

export interface NavItem {
  key: ScreenKey;
  label: string;
  icon: IconKey;
  href: string;
  /** ekrany podświetlające tę pozycję */
  active: ScreenKey[];
  badge?: BadgeKey;
}

/** Grupy nawigacji (kolejność i etykiety z projektu). */
export const NAV: readonly { t: string; items: NavItem[] }[] = [
  {
    t: "Zarządzanie",
    items: [
      { key: "cc", label: "Centrum dowodzenia", icon: "cc", href: href.cc(), active: ["cc"] },
      { key: "facilities", label: "Obiekty", icon: "fac", href: href.facilities(), active: ["facilities", "facility", "wizard"] },
      { key: "devices", label: "Urządzenia", icon: "dev", href: href.devices(), active: ["devices", "device"] },
      { key: "automations", label: "Automatyzacje", icon: "auto", href: href.automations(), active: ["automations", "builder"] },
      { key: "alerts", label: "Alerty", icon: "al", href: href.alerts(), active: ["alerts"], badge: "alerts" },
    ],
  },
  {
    t: "Biznes",
    items: [
      { key: "finance", label: "Finanse i oszczędności", icon: "fin", href: href.finance(), active: ["finance"] },
      { key: "optimization", label: "Optymalizacja", icon: "opt", href: href.optimization(), active: ["optimization"], badge: "opps" },
      { key: "occupancy", label: "Obłożenie i rezerwacje", icon: "occ", href: href.occupancy(), active: ["occupancy"] },
    ],
  },
  {
    t: "Utrzymanie",
    items: [
      { key: "incidents", label: "Awarie i zgłoszenia", icon: "inc", href: href.incidents(), active: ["incidents"], badge: "tickets" },
      { key: "maintenance", label: "Przeglądy i gwarancje", icon: "mnt", href: href.maintenance(), active: ["maintenance"] },
    ],
  },
  {
    t: "System",
    items: [
      { key: "integrations", label: "Integracje", icon: "int", href: href.integrations(), active: ["integrations"] },
      { key: "users", label: "Użytkownicy", icon: "usr", href: href.users(), active: ["users"] },
      { key: "settings", label: "Ustawienia", icon: "set", href: href.settings(), active: ["settings"] },
    ],
  },
];
