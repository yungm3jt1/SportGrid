/**
 * Stałe identyfikatory danych demo (seed). Wspólne dla wszystkich agentów — nie zmieniać bez uzgodnienia.
 * Wszystkie dane, do których odnoszą się te ID, są SYNTETYCZNE (fikcyjne nazwy, ceny, harmonogramy).
 */
export const DEMO_IDS = {
  schools: ["school-01", "school-02", "school-03", "school-04", "school-05"],
  facilities: {
    pitch01: "pitch-01",
    pitch02: "pitch-02",
    hall01: "hall-01",
    hall02: "hall-02",
    pool01: "pool-01",
  },
  resources: {
    pitch01: "pitch-01-full",
    pitch02: "pitch-02-full",
    hall01: "hall-01-main",
    hall02: "hall-02-main",
    hall02Fitness: "hall-02-fitness",
    pool01: "pool-01-session",
  },
  devices: {
    /** VIRTUAL — wbudowany mock, działa bez symulatora */
    pitch01Gate: "dev-pitch-01-gate",
    pitch02Gate: "dev-pitch-02-gate",
    /** HTTP_POLL — dla symulatora Agenta 3 / ESP32 (token z .secrets/device-tokens.json) */
    hall01Entrance: "dev-hall-01-entrance",
    hall01Lights: "dev-hall-01-lights",
    /** VIRTUAL, niska bateria */
    hall02Entrance: "dev-hall-02-entrance",
    /** VIRTUAL, inna strefa — do testu „zła strefa” */
    hall02Fitness: "dev-hall-02-fitness",
    /** VIRTUAL, wymuszona awaria (offline) — scenariusz D */
    pool01Turnstile: "dev-pool-01-turnstile",
    /** HTTP_POLL, licznik wejść/wyjść (count-events) */
    pool01Counter: "dev-pool-01-counter",
  },
  users: {
    resident: "res-001",
    groupLeader: "res-002",
    operator: "operator-01",
    municipal: "municipal-01",
    schoolAdmins: [
      "school-01-admin",
      "school-02-admin",
      "school-03-admin",
      "school-04-admin",
      "school-05-admin",
    ],
  },
  /** Ziarno PRNG seeda — ten sam seed + ta sama data kotwicy = identyczne dane */
  seed: 20261211,
} as const;
