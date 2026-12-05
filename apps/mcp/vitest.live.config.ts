import { defineProject } from "vitest/config";

const conditions = ["@interchain/source", "import", "module", "default"];

// Opt-in suite that hits real chains: `pnpm --filter @interchain/mcp test:live`.
export default defineProject({
  resolve: { conditions },
  ssr: { resolve: { conditions, externalConditions: conditions } },
  test: {
    include: ["test/**/*.live.test.ts"],
    testTimeout: 60_000,
  },
});
