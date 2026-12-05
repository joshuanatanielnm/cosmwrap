import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const conditions = ["@interchain/source", "import", "module", "default"];

export default defineConfig({
  resolve: { conditions, alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  ssr: { resolve: { conditions, externalConditions: conditions } },
  test: {
    include: ["lib/**/*.test.ts"],
    exclude: ["**/node_modules/**"],
  },
});
