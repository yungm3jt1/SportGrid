/*
 * Service worker aplikacji mieszkańca (SportGrid). Bez zależności (bez workboxa).
 *
 * Zasady — świadomie wąskie, żeby nigdy nie podać nieaktualnych danych:
 *  - tylko GET z tego samego originu; kafelki map, glify, OSRM i zdjęcia z Commons idą prosto do sieci,
 *  - NIGDY nie buforujemy /api/ (sesja, ceny, rezerwacje, surowe zdjęcia zarządcy — te obsługuje
 *    cache HTTP przeglądarki przez ETag), /logowanie ani żądań RSC Next.js,
 *  - HTML: zawsze sieć; offline → /offline.html (HTML nie trafia do cache, więc nie ma rozjazdu wersji),
 *  - zasoby statyczne z hashem lub wersjonowane (/_next/static, /vendor, /icons, /splash,
 *    /demo/placeholders): cache-first.
 * Wersja = parametr ?v= z adresu rejestracji (ustawiany przy buildzie) → nowy build = nowy cache,
 * a `activate` usuwa stare.
 */
const VERSION = new URL(self.location.href).searchParams.get("v") || "0";
const PREFIX = "sg-static-";
const STATIC = PREFIX + VERSION;
const OFFLINE_URL = "/offline.html";

const PRECACHE = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/apple-touch-icon.png",
  "/icons/favicon.svg",
  "/vendor/fonts/schibsted-grotesk/SchibstedGrotesk-latin.woff2",
  "/vendor/fonts/schibsted-grotesk/SchibstedGrotesk-latin-ext.woff2",
];

const CACHE_FIRST = ["/_next/static/", "/vendor/", "/icons/", "/splash/", "/demo/placeholders/"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC)
      // cache: "reload" — omijamy cache HTTP, żeby po deployu nie zapisać starej kopii.
      .then((cache) => cache.addAll(PRECACHE.map((u) => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("sg-") && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function isNeverCached(url, req) {
  const p = url.pathname;
  if (p.startsWith("/api/") || p.startsWith("/logowanie")) return true;
  // Żądania „flight” Next.js (nawigacja klienta) — zależne od sesji i wersji builda.
  if (req.headers.get("RSC") || req.headers.get("Next-Router-Prefetch") || url.searchParams.has("_rsc")) return true;
  return false;
}

async function cacheFirst(req) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  // Tylko pełne, poprawne odpowiedzi (bez 206 z Range i bez nieprzezroczystych).
  if (res.ok && res.status === 200 && res.type === "basic") {
    cache.put(req, res.clone()).catch(() => {});
  }
  return res;
}

async function networkWithOfflineFallback(req) {
  try {
    return await fetch(req);
  } catch (err) {
    const offline = await caches.match(OFFLINE_URL);
    if (offline) return offline;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isNeverCached(url, req)) return;

  if (req.mode === "navigate") {
    event.respondWith(networkWithOfflineFallback(req));
    return;
  }
  if (CACHE_FIRST.some((prefix) => url.pathname.startsWith(prefix))) {
    event.respondWith(cacheFirst(req));
  }
  // Wszystko inne: domyślna obsługa przeglądarki (bez respondWith).
});
