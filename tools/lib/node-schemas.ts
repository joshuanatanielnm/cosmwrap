// Node helpers: read descriptor snapshots from disk and build registries.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { SchemaLoader, type SnapshotManifest, type SnapshotStore, type LoadedSchema } from "@interchain/schemas";

const here = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = join(here, "../..");
export const SNAPSHOT_DIR = join(REPO_ROOT, "packages/schemas/snapshots");
export const FIXTURE_DIR = join(REPO_ROOT, "packages/core/test/fixtures");

export function createFsSnapshotStore(dir = SNAPSHOT_DIR): SnapshotStore {
  return {
    async manifest() {
      return JSON.parse(await readFile(join(dir, "manifest.json"), "utf8")) as SnapshotManifest;
    },
    async read(entry) {
      return new Uint8Array(await readFile(join(dir, entry.file)));
    },
  };
}

const loader = new SchemaLoader({ snapshots: createFsSnapshotStore() });

export async function loadSchema(chain: string, appVersion?: string): Promise<LoadedSchema> {
  const r = await loader.load(chain, appVersion ? { appVersion } : {});
  if (!r.ok) throw new Error(`${r.error.message}: ${r.error.tried.join("; ")}`);
  return r.value;
}
