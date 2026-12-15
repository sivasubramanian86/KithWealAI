import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules/**", "dist/**"],
    passWithNoTests: true,
    coverage: {
      provider: "v8",
      include: ["packages/*/src/**/*.{ts,tsx}"],
      exclude: [
        "**/dist/**",
        "**/*.{test,spec}.{ts,tsx}",
        "**/node_modules/**",
        "**/*.config.{js,ts,mjs,cjs}",
        "**/vite.config.*",
        "packages/persistence/src/index.ts",
        "packages/policy-engine/src/index.ts",
        "packages/replay/src/index.ts",
        "packages/shared-contracts/src/index.ts",
        "packages/shared-contracts/src/covenant.ts",
        "packages/shared-contracts/src/mission.ts",
      ],
      thresholds: {
        lines: 100,
        functions: 100,
        branches: 100,
        statements: 100,
      },
    },
  },
});
