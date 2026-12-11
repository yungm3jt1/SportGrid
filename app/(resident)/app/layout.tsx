import type { Metadata, Viewport } from "next";
import { Suspense, type ReactNode } from "react";
import { PublicSessionProvider } from "@/components/auth/PublicSession";
import { InstallHint } from "@/components/pwa/InstallHint";
import { ServiceWorkerRegister } from "@/components/pwa/ServiceWorkerRegister";

/**
 * Ekrany startowe iOS (apple-touch-startup-image): iOS ignoruje background_color z manifestu,
 * a bez obrazu zimny start pokazuje biały błysk. Obraz musi mieć DOKŁADNIE rozmiar ekranu
 * (CSS × DPR) — pliki generuje scripts/gen-pwa-assets.cjs z tej samej listy.
 * [szer. CSS, wys. CSS, DPR]; kolejność = popularność modeli.
 */
const SPLASH: ReadonlyArray<readonly [number, number, number]> = [
  [393, 852, 3], // 14 Pro, 15, 15 Pro, 16
  [402, 874, 3], // 16 Pro, 17, 17 Pro
  [390, 844, 3], // 12, 13, 14, 16e
  [430, 932, 3], // 14 Pro Max, 15 Plus/Pro Max, 16 Plus
  [440, 956, 3], // 16 Pro Max, 17 Pro Max
  [428, 926, 3], // 12/13 Pro Max, 14 Plus
  [375, 812, 3], // X, XS, 11 Pro, 12/13 mini
  [375, 667, 2], // SE 2/3, 8
  [420, 912, 3], // iPhone Air
  // Starsze, wciąż wspierane przez iOS 18 — bez pasującego obrazu zimny start daje biały błysk.
  [414, 896, 2], // XR, 11
  [414, 896, 3], // XS Max, 11 Pro Max
];

const FONTS = [
  "/vendor/fonts/schibsted-grotesk/SchibstedGrotesk-latin.woff2",
  "/vendor/fonts/schibsted-grotesk/SchibstedGrotesk-latin-ext.woff2",
];

// `absolute` — tytuł z prototypu bez szablonu "%s · SportGrid (demo)" z głównego layoutu.
// Manifest linkujemy tylko tutaj (nie app/manifest.ts), żeby panele personelu nie były „instalowalne”.
export const metadata: Metadata = {
  title: { absolute: "SPORTGRID" },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "SportGrid",
    // Treść pod paskiem statusu; odstępy pilnuje --sg-top / --sg-sat (styles/resident.css).
    statusBarStyle: "black-translucent",
    startupImage: SPLASH.map(([w, h, d]) => ({
      url: `/splash/splash-${w * d}x${h * d}.png`,
      media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${d}) and (orientation: portrait)`,
    })),
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/favicon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  // Next 15.5 przy appleWebApp.capable emituje tylko `mobile-web-app-capable`; iOS < 16.4 potrzebuje
  // starej nazwy, inaczej „Dodaj do ekranu początkowego” tworzy zwykłą zakładkę Safari.
  other: { "apple-mobile-web-app-capable": "yes" },
  // iOS nie zamienia cen i numerów rezerwacji na linki tel:.
  formatDetection: { telephone: false },
};

// Pasek systemowy telefonu w kolorze tła aplikacji (ciemny motyw), nie teal z paneli personelu.
// viewportFit "cover" — bez tego env(safe-area-inset-*) zawsze wynosi 0. Bez maximum-scale (dostępność).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#09090B",
  viewportFit: "cover",
};

/**
 * Aplikacja mieszkańca: sesja opcjonalna (przeglądanie bez konta, logowanie dopiero przy zakupie).
 * `.sg-app` włącza ciemny motyw i reguły z styles/resident.css tylko w tym drzewie;
 * tło na całą wysokość, żeby na desktopie poza ramką 430 px nie prześwitywał jasny papier civic.
 */
export default function ResidentAppLayout({ children }: { children: ReactNode }) {
  return (
    <PublicSessionProvider>
      {/* Font prototypu (.font-sg) od razu — bez tego pierwszy ekran miga krojem zastępczym.
          React 19 przenosi <link> do <head>. */}
      {FONTS.map((href) => (
        <link key={href} rel="preload" href={href} as="font" type="font/woff2" crossOrigin="anonymous" />
      ))}
      <div className="sg-app min-h-dvh bg-sg-canvas">
        {children}
        {/* Suspense: InstallHint czyta ?s= (useSearchParams), a strona jest prerenderowana. */}
        <Suspense fallback={null}>
          <InstallHint />
        </Suspense>
      </div>
      <ServiceWorkerRegister />
    </PublicSessionProvider>
  );
}
