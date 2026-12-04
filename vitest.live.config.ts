import { defineConfig } from "vitest/config";

// Opt-in suite that hits real chains: `pnpm test:live`.
export default defineConfig({
  test: {
    include: ["packages/*/src/**/*.live.test.ts"],
    testTimeout: 30_000,
  },
});
