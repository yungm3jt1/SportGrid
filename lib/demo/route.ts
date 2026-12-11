// DEMO: trasa piesza przez nasz proxy /api/demo/walk-route (OSRM FOSSGIS) — usunie go własny endpoint tras w /api/v1 (np. GET /api/v1/routes/walk).

import type { LatLng } from "./location";

export interface WalkRoute {
  /** Geometria trasy w kolejności GeoJSON: [lng, lat]. */
  coordinates: [number, number][];
  distanceM: number;
  durationS: number;
  /** "osrm" = prawdziwa sieć ulic; "fallback" = linia prosta (router nie odpowiedział). */
  source: "osrm" | "fallback";
}

// Cache obietnic (nie wyników): dwa komponenty proszące o tę samą trasę naraz
// (mapa główna i pasek trasy w arkuszu) współdzielą jedno żądanie sieciowe.
const cache = new Map<string, Promise<WalkRoute>>();

const keyOf = (a: LatLng, b: LatLng) =>
  `${a.lng.toFixed(5)},${a.lat.toFixed(5)};${b.lng.toFixed(5)},${b.lat.toFixed(5)}`;

// Kolejka żądań: przy ~34 obiektach trasy do wszystkich naraz zajmowały całą pulę połączeń przeglądarki
// (6 na host w HTTP/1.1; proxy czeka na OSRM do 2,5 s), a kod QR biletu czekał za nimi ~13 s.
// Najwyżej 2 trasy w locie; świeżo poproszona (np. pasek trasy otwartego obiektu) idzie na początek kolejki.
const MAX_IN_FLIGHT = 2;
let inFlight = 0;
const queue: { k: string; run: () => void }[] = [];

function pump() {
  while (inFlight < MAX_IN_FLIGHT && queue.length) {
    const job = queue.shift()!;
    inFlight++;
    job.run();
  }
}

function enqueue<T>(k: string, start: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    queue.push({
      k,
      run: () =>
        start()
          .then(resolve, reject)
          .finally(() => {
            inFlight--;
            pump();
          }),
    });
    pump();
  });
}

/** Ponowna prośba o trasę czekającą w kolejce = ktoś jej teraz potrzebuje → na początek. */
function promote(k: string) {
  const i = queue.findIndex((j) => j.k === k);
  if (i > 0) queue.unshift(...queue.splice(i, 1));
}

/**
 * Pobiera trasę pieszą z `from` do `to`. Nieudane żądanie ani linia prosta (`source: "fallback"`) nie zostają
 * w cache — kolejne zamontowanie pyta ponownie, więc chwilowa awaria routera nie przykleja się do końca karty.
 */
export function fetchWalkRoute(from: LatLng, to: LatLng, signal?: AbortSignal): Promise<WalkRoute> {
  const k = keyOf(from, to);
  let p = cache.get(k);
  if (p) promote(k);
  if (!p) {
    const qs = new URLSearchParams({
      fromLat: String(from.lat),
      fromLng: String(from.lng),
      toLat: String(to.lat),
      toLng: String(to.lng),
    });
    p = enqueue(k, () => fetch(`/api/demo/walk-route?${qs}`, { cache: "no-store" }))
      .then(async (r) => {
        if (!r.ok) throw new Error(`walk-route ${r.status}`);
        const body = (await r.json()) as WalkRoute;
        if (body.source === "fallback") cache.delete(k);
        return body;
      })
      .catch((e: unknown) => {
        cache.delete(k);
        throw e;
      });
    cache.set(k, p);
  }
  if (!signal) return p;
  // AbortSignal przerywa tylko oczekiwanie tego wołającego — wspólne żądanie biegnie dalej dla pozostałych.
  const shared = p;
  return new Promise<WalkRoute>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    shared.then(resolve, reject);
  });
}

/** 960 s → "16 min" (format prototypu; powyżej godziny "1 h 5 min"). */
export function formatWalkDuration(durationS: number): string {
  const min = Math.max(1, Math.round(durationS / 60));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** 1290 m → "1,3 km" (prototyp zawsze pokazuje kilometry z jednym miejscem po przecinku). */
export function formatWalkDistance(distanceM: number): string {
  return `${(Math.max(100, distanceM) / 1000).toFixed(1).replace(".", ",")} km`;
}
