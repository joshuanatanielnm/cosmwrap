import { readFileSync, existsSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildRegistry, parseDescriptorSet, pickSnapshot, type SnapshotManifest } from "@interchain/schemas";
import type { FileRegistry } from "@bufbuild/protobuf";

const require = createRequire(import.meta.url);
export const SNAPSHOT_DIR = dirname(require.resolve("@interchain/schemas/snapshots/manifest.json"));
export const FIXTURE_DIR = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

const cache = new Map<string, FileRegistry>();

/** Registry for a chain from the committed snapshot (offline). */
export function registryFor(chain: string): FileRegistry {
  let r = cache.get(chain);
  if (!r) {
    const manifest = JSON.parse(readFileSync(join(SNAPSHOT_DIR, "manifest.json"), "utf8")) as SnapshotManifest;
    const picked = pickSnapshot(manifest, chain);
    if (!picked) throw new Error(`no snapshot for ${chain}`);
    r = buildRegistry(parseDescriptorSet(new Uint8Array(readFileSync(join(SNAPSHOT_DIR, picked.entry.file))))).registry;
    cache.set(chain, r);
  }
  return r;
}

export function fixtureChains(): string[] {
  if (!existsSync(FIXTURE_DIR)) return [];
  return readdirSync(FIXTURE_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(FIXTURE_DIR, d.name, "index.json")))
    .map((d) => d.name)
    .sort();
}

export interface FixtureIndexEntry {
  name: string;
  hash: string;
  height: string;
  code: number;
  messageTypes: string[];
}

export function fixtureIndex(chain: string): FixtureIndexEntry[] {
  return JSON.parse(readFileSync(join(FIXTURE_DIR, chain, "index.json"), "utf8")) as FixtureIndexEntry[];
}
