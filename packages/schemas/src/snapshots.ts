import type { FetchLike } from "@interchain/chains";

/** One prebuilt descriptor snapshot, as listed in `snapshots/manifest.json`. */
export interface SnapshotEntry {
  chain: string;
  chainId: string;
  appName: string;
  appVersion: string;
  /** File name relative to the snapshots directory. */
  file: string;
  sha256: string;
  fileCount: number;
  bytes: number;
  source: "abci_query:cosmos.reflection.v1" | "grpc:server-reflection" | "buf" | "manual";
  height: string;
  createdAt: string;
}

export interface SnapshotManifest {
  version: 1;
  snapshots: SnapshotEntry[];
}

/** Where snapshot bytes come from. Node tools read files; the web app fetches them. */
export interface SnapshotStore {
  manifest(): Promise<SnapshotManifest>;
  read(entry: SnapshotEntry): Promise<Uint8Array>;
}

/** Store that fetches `manifest.json` and `.binpb` files from a base URL. */
export function createFetchSnapshotStore(baseUrl: string, fetchImpl?: FetchLike): SnapshotStore {
  const f = fetchImpl ?? globalThis.fetch;
  const base = baseUrl.replace(/\/+$/, "");
  let manifest: Promise<SnapshotManifest> | undefined;
  return {
    manifest() {
      manifest ??= f(`${base}/manifest.json`).then(async (r: Response) => {
        if (!r.ok) throw new Error(`snapshot manifest: HTTP ${r.status}`);
        return (await r.json()) as SnapshotManifest;
      });
      return manifest;
    },
    async read(entry) {
      const r = await f(`${base}/${entry.file}`);
      if (!r.ok) throw new Error(`snapshot ${entry.file}: HTTP ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    },
  };
}

/**
 * Pick the snapshot for a chain: the exact app version if we have it,
 * otherwise the newest one for that chain (flagged as a version mismatch).
 */
export function pickSnapshot(
  manifest: SnapshotManifest,
  chain: string,
  appVersion?: string,
): { entry: SnapshotEntry; exact: boolean } | undefined {
  const list = manifest.snapshots.filter((s) => s.chain === chain);
  if (!list.length) return undefined;
  const exact = appVersion ? list.find((s) => s.appVersion === appVersion) : undefined;
  if (exact) return { entry: exact, exact: true };
  const newest = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return newest ? { entry: newest, exact: !appVersion } : undefined;
}
