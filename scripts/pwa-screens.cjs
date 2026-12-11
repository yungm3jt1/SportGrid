/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Weryfikacja powłoki PWA i układu na iPhonie (PLAN §7 krok 6). Narzędzie deweloperskie.
 *
 *   node scripts/pwa-screens.cjs [baseUrl=http://localhost:3100] [outDir]
 *
 * Chromium z emulacją iPhone’a 390×844 @3 (dotyk, UA WebKit). Chromium nie zna env(safe-area-*),
 * więc wstawki symulujemy: .sg-app{--sg-sat:47px;--sg-sab:34px}. Jeśli zainstalowany jest
 * silnik webkit, ten sam przebieg idzie też w nim.
 * Statyczne kontrole (manifest, nagłówki, meta Apple, rozmiary PNG) + zrzuty ekranów + asercje.
 * Kod wyjścia 1, gdy którakolwiek twarda asercja nie przejdzie; miękkie (zależne od danych) → „UWAGA”.
 */
const fs = require("node:fs");
const path = require("node:path");

const BASE = (process.argv[2] || "http://localhost:3100").replace(/\/$/, "");
const OUT =
  process.argv[3] ||
  "C:/Users/niger/AppData/Local/Temp/claude/1ec0daec3871ccd5/a5a289c3-2486-46cf-8c9f-ba1e9c22d1e9/scratchpad/pwa/screens";
const PUBLIC = path.resolve(__dirname, "../public");
const REAL_FACILITY = process.env.PWA_REAL_FACILITY || "osm-way-636550083"; // basen SP30 (zdjęcie z Commons)
const PILOT_FACILITY = "pool-01";
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const INSETS = ".sg-app{--sg-sat:47px;--sg-sab:34px}";

function loadPlaywright() {
  for (const c of [path.resolve(__dirname, "../e2e/node_modules/playwright"), "C:/Users/niger/Projects/SmartGrid/e2e/node_modules/playwright"]) {
    if (fs.existsSync(c)) return require(c);
  }
  throw new Error("Nie znaleziono Playwright (e2e/node_modules/playwright).");
}

const results = [];
let failed = 0;
function check(name, ok, detail = "", soft = false) {
  results.push({ name, ok, detail, soft });
  if (!ok && !soft) failed++;
  console.log(`${ok ? "OK   " : soft ? "UWAGA" : "BŁĄD "} ${name}${detail ? ` — ${detail}` : ""}`);
}

function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

async function staticChecks() {
  const man = await fetch(`${BASE}/manifest.webmanifest`);
  check("manifest 200", man.status === 200, String(man.status));
  check("manifest Content-Type", /application\/manifest\+json/.test(man.headers.get("content-type") || ""), man.headers.get("content-type") || "");
  const manifest = man.ok ? await man.json() : {};
  check("manifest start_url/display", manifest.start_url === "/app" && manifest.display === "standalone");

  const sw = await fetch(`${BASE}/sw.js`);
  check("sw.js no-cache", /no-cache/.test(sw.headers.get("cache-control") || ""), sw.headers.get("cache-control") || "");

  const off = await fetch(`${BASE}/offline.html`);
  check("offline.html 200", off.status === 200);

  const html = await (await fetch(`${BASE}/app`)).text();
  check("meta apple-mobile-web-app-capable", /name="apple-mobile-web-app-capable"\s+content="yes"/.test(html));
  check("meta status-bar black-translucent", /name="apple-mobile-web-app-status-bar-style"\s+content="black-translucent"/.test(html));
  check("viewport-fit=cover", /viewport-fit=cover/.test(html));
  const startup = (html.match(/rel="apple-touch-startup-image"/g) || []).length;
  check("11× apple-touch-startup-image", startup === 11, String(startup));
  check("apple-touch-icon", /rel="apple-touch-icon"/.test(html));
  check("link manifest", /rel="manifest"\s+href="\/manifest.webmanifest"/.test(html));

  // Każdy PNG ma dokładnie zadeklarowany rozmiar (IHDR).
  for (const icon of manifest.icons || []) {
    if (icon.type !== "image/png") continue;
    const [w, h] = icon.sizes.split("x").map(Number);
    const s = pngSize(path.join(PUBLIC, icon.src));
    check(`PNG ${icon.src}`, s.w === w && s.h === h, `${s.w}x${s.h}`);
  }
  const at = pngSize(path.join(PUBLIC, "icons/apple-touch-icon.png"));
  check("PNG apple-touch-icon 180", at.w === 180 && at.h === 180, `${at.w}x${at.h}`);
  const re = /href="\/splash\/splash-(\d+)x(\d+)\.png"[^>]*media="\(device-width: (\d+)px\) and \(device-height: (\d+)px\) and \(-webkit-device-pixel-ratio: (\d)\)/g;
  let m;
  while ((m = re.exec(html))) {
    const [, pw, ph, cw, ch, d] = m.map(Number);
    const s = pngSize(path.join(PUBLIC, `splash/splash-${pw}x${ph}.png`));
    check(`PNG splash ${pw}x${ph}`, s.w === pw && s.h === ph && cw * d === pw && ch * d === ph, `${s.w}x${s.h}`);
  }
}

async function run(browserType, label) {
  let browser;
  try {
    browser = await browserType.launch();
  } catch (e) {
    console.log(`(${label} niedostępny: ${String(e.message || e).split("\n")[0]})`);
    return;
  }
  const dir = path.join(OUT, label);
  fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: label === "chromium", // webkit w Playwright nie obsługuje isMobile na Windows
    hasTouch: true,
    userAgent: IPHONE_UA,
    locale: "pl-PL",
    timezoneId: "Europe/Warsaw",
  });
  const page = await ctx.newPage();
  const shot = (name) => page.screenshot({ path: path.join(dir, `${name}.png`) }).catch(() => {});
  const insets = () => page.addStyleTag({ content: INSETS }).catch(() => {});
  const settle = (ms = 900) => page.waitForTimeout(ms);
  const noOverflow = async (name) => {
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
    check(`[${label}] ${name}: brak poziomego przewijania`, o.sw <= o.w, `${o.sw} ≤ ${o.w}`);
  };

  // 1. Home: klastry pinezek, górny pasek pod wyspą, dolna nawigacja nad wskaźnikiem Home.
  await page.goto(`${BASE}/app`, { waitUntil: "networkidle" }).catch(() => {});
  await insets();
  await page.waitForSelector(".maplibregl-canvas", { timeout: 20000 }).catch(() => {});
  await settle(2500);
  await shot("01-home");
  const topBar = await page.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find((x) => /Szukaj obiektu/.test(x.textContent || ""));
    return b ? b.getBoundingClientRect().top : null;
  });
  check(`[${label}] TopBar top ≥ 53 px`, topBar !== null && topBar >= 53, String(topBar));
  const navPad = await page.evaluate(() => {
    const n = document.querySelector('nav[aria-label="Główna nawigacja"]');
    return n ? parseFloat(getComputedStyle(n).paddingBottom) : null;
  });
  check(`[${label}] BottomNav padding-bottom ≥ 34 px`, navPad !== null && navPad >= 34, String(navPad));
  const markers = await page.evaluate(() => document.querySelectorAll(".maplibregl-marker").length);
  check(`[${label}] pinezki DOM ≤ 15`, markers <= 15, String(markers));
  await noOverflow("home");

  // 2. Wyszukiwanie z symulowaną klawiaturą (336 px).
  const searchBtn = page.locator("button", { hasText: "Szukaj obiektu" }).first();
  if (await searchBtn.count()) {
    await searchBtn.click().catch(() => {});
    await settle();
    await page.addStyleTag({ content: ".sg-app{--sg-kb:336px}" }).catch(() => {});
    await page.keyboard.type("basen", { delay: 40 }).catch(() => {});
    await settle();
    await shot("02-search-kb");
    await page.addStyleTag({ content: ".sg-app{--sg-kb:0px}" }).catch(() => {});
    // 3. Wyniki
    await page.keyboard.press("Enter").catch(() => {});
    await settle(1500);
    await shot("03-results");
    await noOverflow("results");
  } else check(`[${label}] przycisk wyszukiwania`, false, "nie znaleziono", true);

  // 4. Obiekt rzeczywisty (zdjęcie z Commons + atrybucja).
  await page.goto(`${BASE}/app?s=facility&f=${REAL_FACILITY}`, { waitUntil: "networkidle" }).catch(() => {});
  await insets();
  await settle(2000);
  await shot("04-facility-real");
  // Podpis zdjęcia z Commons (galeria jest niżej w arkuszu — przewijamy do niego). Pierwszy link OSM
  // w DOM to zwinięta kontrolka atrybucji MapLibre, więc nie bierzemy „pierwszego lepszego”.
  const attrib = page.locator('a[href*="creativecommons.org"], a[href*="commons.wikimedia.org"]').first();
  if (await attrib.count()) await attrib.scrollIntoViewIfNeeded().catch(() => {});
  check(`[${label}] link atrybucji widoczny`, (await attrib.count()) > 0 && (await attrib.isVisible().catch(() => false)), "", true);
  await noOverflow("facility-real");

  // 5. Obiekt pilotażowy.
  await page.goto(`${BASE}/app?s=facility&f=${PILOT_FACILITY}`, { waitUntil: "networkidle" }).catch(() => {});
  await insets();
  await settle(2000);
  await shot("05-facility-pilot");

  // 6. Arkusz płatności / logowania (o ile da się dojść bez danych sesji).
  const cta = page.locator("button", { hasText: /Zarezerwuj|Kup|Zapłać/ }).last();
  if (await cta.count()) {
    await cta.click().catch(() => {});
    await settle(1200);
    await shot("06-sheet");
  }

  // 7. Bilety.
  await page.goto(`${BASE}/app?s=tickets`, { waitUntil: "networkidle" }).catch(() => {});
  await insets();
  await settle(1500);
  await shot("07-tickets");
  await noOverflow("tickets");

  // 8. Reduced motion: stan arkusza ląduje w geometrii końcowej bez animacji.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`${BASE}/app`, { waitUntil: "networkidle" }).catch(() => {});
  await insets();
  await settle(1500);
  const sheetH = await page.evaluate(() => {
    const s = document.querySelector("[data-sheet-h]");
    if (!s) return null;
    // Arkusz jedzie transformem (warstwa ma pełną wysokość ramy) — widoczna wysokość to dół ramy − górna krawędź.
    const frame = s.closest(".sg-frame") || document.documentElement;
    const bottom = frame.getBoundingClientRect().bottom;
    return { declared: Number(s.getAttribute("data-sheet-h")), actual: Math.round(bottom - s.getBoundingClientRect().top) };
  });
  check(`[${label}] reduced-motion: data-sheet-h osiągnięte`, sheetH !== null && Math.abs(sheetH.actual - sheetH.declared) <= 40, JSON.stringify(sheetH), true);
  await shot("08-home-reduced-motion");
  await page.emulateMedia({ reducedMotion: "no-preference" });

  // 9. Service worker i offline (tylko build produkcyjny rejestruje SW).
  const swActive = await page
    .evaluate(async () => {
      if (!("serviceWorker" in navigator)) return false;
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 8000))]);
      return !!(reg && reg.active);
    })
    .catch(() => false);
  if (swActive) {
    check(`[${label}] SW aktywny`, true);
    await settle(1500); // precache
    const apiCached = await page.evaluate(async () => {
      const hits = [];
      for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (new URL(r.url).pathname.startsWith("/api/")) hits.push(r.url);
      return hits;
    });
    check(`[${label}] cache bez /api/`, apiCached.length === 0, apiCached.slice(0, 3).join(", "));
    const precached = await page.evaluate(async () => !!(await caches.match("/offline.html")));
    check(`[${label}] offline.html w precache`, precached);
    await ctx.setOffline(true);
    await page.reload({ waitUntil: "load" }).catch(() => {});
    await settle(800);
    const offlineText = await page.textContent("body").catch(() => "");
    // Chromium w Playwright nie zawsze odcina sieć samego SW przy setOffline — wtedy tylko ostrzeżenie
    // (fallback sprawdzony osobno przez zatrzymanie serwera).
    check(`[${label}] offline → offline.html`, /Brak połączenia/.test(offlineText || ""), "", true);
    await shot("09-offline");
    await ctx.setOffline(false);
  } else {
    check(`[${label}] SW aktywny (tylko next start)`, false, "brak — serwer dev?", true);
  }

  await browser.close();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await staticChecks().catch((e) => check("kontrole statyczne", false, String(e)));
  const pw = loadPlaywright();
  await run(pw.chromium, "chromium");
  await run(pw.webkit, "webkit");
  fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({ base: BASE, failed, results }, null, 2));
  console.log(`\n${failed ? `${failed} błąd(ów)` : "Wszystkie twarde asercje OK"} — zrzuty: ${OUT}`);
  process.exit(failed ? 1 : 0);
})();
