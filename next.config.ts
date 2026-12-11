import type { NextConfig } from "next";

/** Cache statycznych plików PWA (ikony, ekrany startowe) — zmieniają się rzadko, nazwy są stałe. */
const WEEK = "public, max-age=604800";

const nextConfig: NextConfig = {
  // NEXT_DIST_DIR pozwala zbudować produkcyjnie obok działającego `next dev` (wspólny katalog .next koliduje)
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  poweredByHeader: false,
  // Pakiety workspace (np. packages/optimizer) są w TS — Next je transpiluje.
  transpilePackages: ["@sportgrid/optimizer"],
  serverExternalPackages: ["@prisma/client"],
  // Wersja service workera wyliczana przy buildzie: nowy build → nowy adres /sw.js?v= → nowy SW i cache.
  // SW_VERSION pozwala ją przypiąć (np. sha commita w CI).
  env: {
    NEXT_PUBLIC_SW_VERSION: process.env.SW_VERSION ?? Date.now().toString(36),
  },
  async headers() {
    return [
      {
        // Przeglądarka musi zawsze sprawdzać nowy SW, inaczej stary cache żyje do 24 h.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          { key: "Content-Type", value: "application/manifest+json; charset=utf-8" },
          { key: "Cache-Control", value: "public, max-age=3600" },
        ],
      },
      { source: "/icons/:path*", headers: [{ key: "Cache-Control", value: WEEK }] },
      { source: "/splash/:path*", headers: [{ key: "Cache-Control", value: WEEK }] },
    ];
  },
};

export default nextConfig;
