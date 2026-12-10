// DEMO: tor basenu na wyłączność — usunie go osobny zasób EXCLUSIVE "tor" w /api/v1 (dziś basen ma tylko sesję CAPACITY).
// Pod spodem robimy hold zwykłej sesji basenu z partySize = liczba osób; cenę 80 zł/h pokazujemy tylko w UI.

/** 80 zł za godzinę, cały tor (grosze). */
export const LANE_PRICE_GROSZE = 8000;
/** Najwyżej 8 osób na torze (prototyp: "Najwyżej 8"). */
export const LANE_MAX_PEOPLE = 8;
/** Po wyłączeniu toru prototyp wraca do 2 osób. */
export const LANE_OFF_PARTY = 2;

/** Tor ma sens tylko na basenie. */
export function facilityHasLane(kind: string): boolean {
  return kind === "POOL";
}
