import type { FileRegistry } from "@bufbuild/protobuf";
import type { ChainClient } from "@interchain/transport";
import { fetchReflectionDescriptors } from "./reflection.js";
import { buildRegistry, parseDescriptorSet, type BuildReport } from "./registry.js";
import { pickSnapshot, type SnapshotStore } from "./snapshots.js";

export interface LoadedSchema {
  chain: string;
  appVersion: string;
  registry: FileRegistry;
  source: "snapshot" | "reflection";
  /** False when the snapshot was built for another app version than the chain runs. */
  exactVersion: boolean;
  report: BuildReport;
}

export type LoadResult = { ok: true; value: LoadedSchema } | { ok: false; error: { message: string; tried: string[] } };

/**
 * Loads a chain's descriptors in discovery order (snapshot, then live
 * reflection) and caches the built registry per chain + app version.
 */
export class SchemaLoader {
  private readonly cache = new Map<string, Promise<LoadResult>>();

  constructor(private readonly opts: { snapshots?: SnapshotStore } = {}) {}

  load(chain: string, opts: { appVersion?: string; client?: ChainClient; preferLive?: boolean } = {}): Promise<LoadResult> {
    const key = `${chain}@${opts.appVersion ?? "*"}`;
    let p = this.cache.get(key);
    if (!p) {
      p = this.loadUncached(chain, opts);
      this.cache.set(key, p);
      p.then((r) => !r.ok && this.cache.delete(key), () => this.cache.delete(key));
    }
    return p;
  }

  private async loadUncached(
    chain: string,
    opts: { appVersion?: string; client?: ChainClient; preferLive?: boolean },
  ): Promise<LoadResult> {
    const tried: string[] = [];
    let mismatch: LoadedSchema | undefined;
    if (this.opts.snapshots && !opts.preferLive) {
      try {
        const picked = pickSnapshot(await this.opts.snapshots.manifest(), chain, opts.appVersion);
        if (picked) {
          const bytes = await this.opts.snapshots.read(picked.entry);
          const { registry, report } = buildRegistry(parseDescriptorSet(bytes));
          const loaded: LoadedSchema = {
            chain,
            appVersion: picked.entry.appVersion,
            registry,
            source: "snapshot",
            exactVersion: picked.exact,
            report,
          };
          if (picked.exact || !opts.client) return { ok: true, value: loaded };
          mismatch = loaded;
          tried.push(`snapshot ${picked.entry.appVersion} != ${opts.appVersion}`);
        } else tried.push("snapshot: none for chain");
      } catch (e) {
        tried.push(`snapshot: ${String(e)}`);
      }
    }
    if (opts.client) {
      const r = await fetchReflectionDescriptors(opts.client);
      if (r.ok) {
        const { registry, report } = buildRegistry(r.value.set);
        return {
          ok: true,
          value: { chain, appVersion: opts.appVersion ?? "", registry, source: "reflection", exactVersion: true, report },
        };
      }
      tried.push(`reflection: ${r.error.message}`);
    }
    // A slightly stale snapshot beats nothing.
    if (mismatch) return { ok: true, value: mismatch };
    return { ok: false, error: { message: `No descriptors for ${chain}`, tried } };
  }
}
