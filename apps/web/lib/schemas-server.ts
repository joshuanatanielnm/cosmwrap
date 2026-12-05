import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { SchemaLoader, type SnapshotManifest, type SnapshotStore } from "@interchain/schemas";

const dir = join(process.cwd(), "public", "snapshots");

const store: SnapshotStore = {
  async manifest() {
    return JSON.parse(await readFile(join(dir, "manifest.json"), "utf8")) as SnapshotManifest;
  },
  async read(entry) {
    return new Uint8Array(await readFile(join(dir, entry.file)));
  },
};

/** Server-side loader for share-link metadata and OG images. Registries stay cached per instance. */
export const serverLoader = new SchemaLoader({ snapshots: store });
