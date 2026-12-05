// Reads the bundled descriptor snapshots from disk (Node only).
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { SnapshotManifest, SnapshotStore } from "@interchain/schemas";

/**
 * Where the snapshot files live: `INTERCHAIN_SNAPSHOT_DIR`, then `snapshots/`
 * next to the built bundle (the published package copies them into dist/),
 * then the @interchain/schemas workspace package (running from source).
 */
export function findSnapshotDir(env: Record<string, string | undefined> = process.env): string | undefined {
  const candidates: string[] = [];
  if (env["INTERCHAIN_SNAPSHOT_DIR"]) candidates.push(env["INTERCHAIN_SNAPSHOT_DIR"]);
  candidates.push(fileURLToPath(new URL("./snapshots/", import.meta.url)));
  try {
    const require = createRequire(import.meta.url);
    candidates.push(dirname(require.resolve("@interchain/schemas/snapshots/manifest.json")));
  } catch {
    /* not resolvable from the bundle; fine */
  }
  return candidates.find((d) => existsSync(join(d, "manifest.json")));
}

export function createFsSnapshotStore(dir: string): SnapshotStore {
  let manifest: Promise<SnapshotManifest> | undefined;
  return {
    manifest() {
      manifest ??= readFile(join(dir, "manifest.json"), "utf8").then((t) => JSON.parse(t) as SnapshotManifest);
      return manifest;
    },
    async read(entry) {
      return new Uint8Array(await readFile(join(dir, entry.file)));
    },
  };
}
