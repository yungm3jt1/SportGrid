import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Pakiety workspace (np. packages/optimizer) są w TS — Next je transpiluje.
  transpilePackages: ["@sportgrid/optimizer"],
  serverExternalPackages: ["@prisma/client"],
};

export default nextConfig;
