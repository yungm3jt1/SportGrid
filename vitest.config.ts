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
    // Backend + testy integracyjne pakietów Agenta 3 z prawdziwym backendem (*.itest.ts).
    // Testy jednostkowe pakietów (*.unit.ts, node --test) uruchamia `npm run test:packages`.
    include: ["tests/**/*.test.ts", "packages/*/integration/**/*.itest.ts"],
    globalSetup: ["tests/global-setup.ts"],
    setupFiles: ["tests/setup-env.ts"],
    // Testy integracyjne współdzielą jedną bazę testową — uruchamiamy pliki sekwencyjnie.
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
