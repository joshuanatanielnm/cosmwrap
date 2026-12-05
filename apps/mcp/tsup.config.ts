import { cp } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { defineConfig } from "tsup";

const require = createRequire(import.meta.url);

export default defineConfig({
  entry: ["src/index.ts", "src/cli.ts"],
  format: ["esm"],
  dts: { entry: "src/index.ts" },
  clean: true,
  sourcemap: true,
  target: "node22",
  platform: "node",
  // The @interchain/* workspace packages are bundled so the published tarball
  // stands alone; npm dependencies stay external.
  noExternal: [/^@interchain\//],
  esbuildOptions(options) {
    options.conditions = ["@interchain/source", ...(options.conditions ?? [])];
  },
  async onSuccess() {
    // Descriptor snapshots ship inside dist/ and are found next to the bundle.
    const src = dirname(require.resolve("@interchain/schemas/snapshots/manifest.json"));
    await cp(src, "dist/snapshots", { recursive: true });
  },
});
