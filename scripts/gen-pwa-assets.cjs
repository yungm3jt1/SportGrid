/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Generator ikon i ekranów startowych PWA (tylko narzędzie deweloperskie, nie część builda).
 * Bez nowych zależności: renderuje SVG znaku przez istniejącą instalację Playwright (Chromium).
 *
 *   node scripts/gen-pwa-assets.cjs
 *
 * Wynik: public/icons/*, public/splash/*. Na końcu sprawdza nagłówek IHDR każdego PNG,
 * bo iOS ignoruje ekran startowy, którego rozmiar nie zgadza się co do piksela z urządzeniem.
 */
const fs = require("node:fs");
const path = require("node:path");

// Playwright z e2e tego worktree, a gdy go brak — z głównego repo (ta sama wersja 1.56).
function loadPlaywright() {
  const candidates = [
    path.resolve(__dirname, "../e2e/node_modules/playwright"),
    "C:/Users/niger/Projects/SmartGrid/e2e/node_modules/playwright",
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return require(c);
  }
  throw new Error("Nie znaleziono Playwright (e2e/node_modules/playwright).");
}

const OUT = path.resolve(__dirname, "../public");
const BG = "#09090B";
const TILE = "#F5F5F5";
const SIGNAL = "#C9F04F";

/**
 * Znak z components/layout/BrandMark.tsx: siatka 2×2, prawe górne pole w kolorze sygnału.
 * Bez zewnętrznego prostokąta — ikonę zaokrągla iOS, a tło ma być jednolicie ciemne jak aplikacja.
 */
const glyph = (px) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="${px}" height="${px}">` +
  `<rect x="0" y="0" width="7" height="7" rx="2" fill="${TILE}" opacity=".9"/>` +
  `<rect x="9" y="0" width="7" height="7" rx="2" fill="${SIGNAL}"/>` +
  `<rect x="0" y="9" width="7" height="7" rx="2" fill="${TILE}" opacity=".9"/>` +
  `<rect x="9" y="9" width="7" height="7" rx="2" fill="${TILE}" opacity=".9"/>` +
  `</svg>`;

/** Favicon w kartach przeglądarki: znak na zaokrąglonym ciemnym kwadracie (jak BrandMark, wersja ciemna). */
const FAVICON =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28">` +
  `<rect width="28" height="28" rx="8" fill="${BG}"/>` +
  `<rect x="6" y="6" width="7" height="7" rx="2" fill="${TILE}" opacity=".9"/>` +
  `<rect x="15" y="6" width="7" height="7" rx="2" fill="${SIGNAL}"/>` +
  `<rect x="6" y="15" width="7" height="7" rx="2" fill="${TILE}" opacity=".9"/>` +
  `<rect x="15" y="15" width="7" height="7" rx="2" fill="${TILE}" opacity=".9"/>` +
  `</svg>\n`;

const page = (w, h, glyphPx) =>
  `<!doctype html><html><body style="margin:0;width:${w}px;height:${h}px;background:${BG};` +
  `display:grid;place-items:center;overflow:hidden">${glyph(glyphPx)}</body></html>`;

/** Ekrany startowe: [szer. CSS, wys. CSS, DPR] — musi się zgadzać z SPLASH w app/(resident)/app/layout.tsx. */
const SPLASH = [
  [393, 852, 3],
  [402, 874, 3],
  [390, 844, 3],
  [430, 932, 3],
  [440, 956, 3],
  [428, 926, 3],
  [375, 812, 3],
  [375, 667, 2],
  [420, 912, 3],
  [414, 896, 2],
  [414, 896, 3],
];

/** Odczyt szerokości/wysokości z nagłówka IHDR (bajty 16–23) — bez bibliotek graficznych. */
function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32BE(0) !== 0x89504e47 || b.toString("ascii", 12, 16) !== "IHDR") throw new Error(`${file}: to nie PNG`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

async function main() {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  const expected = [];
  const shot = async (file, w, h, glyphPx, dpr = 1) => {
    const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    await p.setContent(page(w, h, glyphPx));
    const out = path.join(OUT, file);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await p.screenshot({ path: out, omitBackground: false });
    await p.close();
    expected.push([out, w * dpr, h * dpr]);
  };

  // apple-touch-icon musi być nieprzezroczysty i bez zaokrągleń (iOS sam przycina rogi).
  await shot("icons/apple-touch-icon.png", 180, 180, 96);
  await shot("icons/icon-192.png", 192, 192, 104);
  await shot("icons/icon-512.png", 512, 512, 276);
  // maskable: znak w środkowych 80% (Android może przyciąć do koła)
  await shot("icons/icon-maskable-512.png", 512, 512, 220);
  for (const [w, h, d] of SPLASH) {
    await shot(`splash/splash-${w * d}x${h * d}.png`, w, h, Math.round(w / 5), d);
  }
  await browser.close();

  fs.writeFileSync(path.join(OUT, "icons/favicon.svg"), FAVICON);

  let bad = 0;
  for (const [file, w, h] of expected) {
    const s = pngSize(file);
    const ok = s.w === w && s.h === h;
    if (!ok) bad++;
    console.log(`${ok ? "ok " : "ZŁY"} ${path.relative(OUT, file)} ${s.w}x${s.h}${ok ? "" : ` (oczekiwano ${w}x${h})`}`);
  }
  if (bad) {
    console.error(`${bad} plik(ów) ma zły rozmiar`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
