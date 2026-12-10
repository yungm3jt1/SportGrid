// DEMO: stała lokalizacja użytkownika — usunie ją geolokalizacja przeglądarki (navigator.geolocation) po zgodzie użytkownika.
// Celowo NIE pytamy przeglądarki o pozycję: demo ma działać identycznie na każdym laptopie i bez okna zgody.

export interface LatLng {
  lat: number;
  lng: number;
}

/** DEMO: punkt w środku obiektów seeda (lat 51.21–51.27, lng 22.52–22.60). */
export const DEMO_USER_LOCATION: LatLng = { lat: 51.245, lng: 22.555 };

/** Odległość po łuku Ziemi (wzór haversine) w metrach. */
export function haversineM(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** DEMO: piesza prędkość i współczynnik krętości ulic (estimateWalk — także fallback serwera tras). */
export const WALK_SPEED_KMH = 4.8;
export const STREET_DETOUR = 1.3;

/**
 * Szacunek dojścia bez routera: linia prosta × 1.3 (ulice nie biegną po prostej) przy 4,8 km/h.
 * Na listach to tylko zastępnik do czasu, aż przyjdzie prawdziwa trasa: useResidentData pyta
 * /api/demo/walk-route (OSRM) o KAŻDY aktywny obiekt przy wczytaniu (N żądań; serwer je cache'uje).
 * Ten sam wzór daje też fallback (linia prosta), gdy router nie odpowie.
 */
export function estimateWalk(from: LatLng, to: LatLng): { distanceM: number; durationS: number } {
  const distanceM = haversineM(from, to) * STREET_DETOUR;
  const durationS = distanceM / ((WALK_SPEED_KMH * 1000) / 3600);
  return { distanceM, durationS };
}
