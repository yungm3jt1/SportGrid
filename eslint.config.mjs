import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __dirname = dirname(fileURLToPath(import.meta.url));
const compat = new FlatCompat({ baseDirectory: __dirname });

const config = [
  // packages/* (Agent 3) mają własny typecheck i testy (node --test).
  // .next-*: osobne katalogi buildów (NEXT_DIST_DIR, e2e); public/vendor: dołączone minifikowane biblioteki.
  { ignores: [".next/**", ".next-*/**", "node_modules/**", "edge/**", "coverage/**", "next-env.d.ts", "packages/**", "public/vendor/**"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // Testy integracyjne operują na surowym JSON odpowiedzi HTTP.
    files: ["tests/**/*.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
];

export default config;
