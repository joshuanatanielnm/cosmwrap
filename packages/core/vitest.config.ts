import { defineProject } from "vitest/config";

const conditions = ["@interchain/source", "import", "module", "default"];

export default defineProject({
  resolve: { conditions },
  ssr: { resolve: { conditions, externalConditions: conditions } },
  test: {
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    exclude: ["**/*.live.test.ts", "**/node_modules/**"],
  },
});
