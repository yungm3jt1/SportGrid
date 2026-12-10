// DEMO: proxy trasy pieszej do publicznego OSRM (FOSSGIS) — usunie go własny serwis tras (np. GET /api/v1/routes/walk z lokalnym OSRM/Valhalla).
//
// Dlaczego proxy, a nie fetch z przeglądarki:
// 1) jeden User-Agent identyfikujący projekt (wymóg zasad publicznego serwera FOSSGIS),
// 2) cache w pamięci — ten sam odcinek user→obiekt nie obciąża cudzej usługi przy każdym otwarciu,
// 3) twardy limit czasu i fallback: demo działa także offline (linia prosta zamiast błędu).

import { z } from "zod";
import { DEMO_USER_LOCATION, STREET_DETOUR, WALK_SPEED_KMH, haversineM } from "@/lib/demo/location";

export const dynamic = "force-dynamic";

const OSRM_BASE = "https://routing.openstreetmap.de/routed-foot/route/v1/foot";
const TIMEOUT_MS = 2500;
const USER_AGENT = "SPORTGRID-demo (hackathon)";
const CACHE_MAX = 200;

// z.coerce: parametry zapytania zawsze przychodzą jako tekst. Zakresy lat/lng chronią przed śmieciami w URL do OSRM.
const Query = z.object({
  fromLat: z.coerce.number().min(-90).max(90).default(DEMO_USER_LOCATION.lat),
  fromLng: z.coerce.number().min(-180).max(180).default(DEMO_USER_LOCATION.lng),
  toLat: z.coerce.number().min(-90).max(90),
  toLng: z.coerce.number().min(-180).max(180),
});

interface WalkRouteBody {
  coordinates: [number, number][];
  distanceM: number;
  durationS: number;
  source: "osrm" | "fallback";
}

// Cache żyje tyle co proces serwera — wystarczy na demo; trzymamy tylko udane odpowiedzi OSRM,
// żeby chwilowa awaria routera nie "przykleiła" linii prostej na stałe.
const cache = new Map<string, WalkRouteBody>();

function fallback(from: { lat: number; lng: number }, to: { lat: number; lng: number }): WalkRouteBody {
  const distanceM = haversineM(from, to) * STREET_DETOUR;
  return {
    coordinates: [
      [from.lng, from.lat],
      [to.lng, to.lat],
    ],
    distanceM: Math.round(distanceM),
    durationS: Math.round(distanceM / ((WALK_SPEED_KMH * 1000) / 3600)),
    source: "fallback",
  };
}

const OsrmResponse = z.object({
  code: z.string(),
  routes: z
    .array(
      z.object({
        distance: z.number(),
        duration: z.number(),
        geometry: z.object({ coordinates: z.array(z.tuple([z.number(), z.number()])) }),
      }),
    )
    .optional(),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const parsed = Query.safeParse(Object.fromEntries([...url.searchParams].filter(([, v]) => v !== "")));
  if (!parsed.success) {
    return Response.json(
      {
        error: {
          code: "VALIDATION",
          message: "Nieprawidłowe dane wejściowe",
          details: { issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
        },
      },
      { status: 422, headers: { "Cache-Control": "no-store" } },
    );
  }
  const q = parsed.data;
  const from = { lat: q.fromLat, lng: q.fromLng };
  const to = { lat: q.toLat, lng: q.toLng };
  // 5 miejsc po przecinku ≈ 1 m — wystarczająco dokładny klucz cache.
  const key = [from.lng, from.lat, to.lng, to.lat].map((n) => n.toFixed(5)).join(",");

  const hit = cache.get(key);
  if (hit) return Response.json(hit, { headers: { "Cache-Control": "no-store", "X-Route-Cache": "HIT" } });

  let body: WalkRouteBody;
  try {
    // OSRM przyjmuje współrzędne w kolejności lng,lat.
    const target = `${OSRM_BASE}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const res = await fetch(target, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`OSRM ${res.status}`);
    const data = OsrmResponse.parse(await res.json());
    const r = data.routes?.[0];
    if (data.code !== "Ok" || !r || r.geometry.coordinates.length < 2) throw new Error(`OSRM ${data.code}`);
    body = {
      coordinates: r.geometry.coordinates,
      distanceM: Math.round(r.distance),
      durationS: Math.round(r.duration),
      source: "osrm",
    };
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
    cache.set(key, body);
  } catch {
    // Timeout, brak sieci, zła odpowiedź — demo nie może się wysypać: rysujemy linię prostą.
    body = fallback(from, to);
  }
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}
