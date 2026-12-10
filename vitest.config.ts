import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: [
      { find: "@sportgrid/optimizer/benchmark", replacement: path.resolve(__dirname, "packages/optimizer/src/benchmark.ts") },
      { find: "@sportgrid/optimizer", replacement: path.resolve(__dirname, "packages/optimizer/src/index.ts") },
      { find: /^@\//, replacement: path.resolve(__dirname) + "/" },
    ],
  },
  test: {
    environment: "node",
    // Pakiety Agenta 3 mają własne testy (node --test, *.unit.ts) — tu tylko testy backendu.
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    setupFiles: ["tests/setup-env.ts"],
    // Testy integracyjne współdzielą jedną bazę testową — uruchamiamy pliki sekwencyjnie.
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
