import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // NEXT_DIST_DIR pozwala zbudować produkcyjnie obok działającego `next dev` (wspólny katalog .next koliduje)
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  poweredByHeader: false,
  // Pakiety workspace (np. packages/optimizer) są w TS — Next je transpiluje.
  transpilePackages: ["@sportgrid/optimizer"],
  serverExternalPackages: ["@prisma/client"],
};

export default nextConfig;
