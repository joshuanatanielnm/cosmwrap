// Writes versioned descriptor snapshots for the launch chains to
// packages/schemas/snapshots/<chain>-<appVersion>.binpb and updates manifest.json.
//
//   pnpm snapshot                      # cosmoshub osmosis neutron
//   pnpm snapshot devnet               # local Docker devnet (tools/devnet)
//   pnpm snapshot -- --probe           # only report whether reflection answers over abci_query
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { getChain, type ChainInfo } from "@interchain/chains";
import { ChainClient } from "@interchain/transport";
import {
  buildRegistry,
  fetchReflectionDescriptors,
  serializeDescriptorSet,
  type SnapshotEntry,
  type SnapshotManifest,
} from "@interchain/schemas";
import type { FileDescriptorProto } from "@bufbuild/protobuf/wkt";
import { gatherViaGrpc } from "./grpc-reflection.js";

const here = dirname(fileURLToPath(import.meta.url));
export const SNAPSHOT_DIR = join(here, "../../packages/schemas/snapshots");

const args = process.argv.slice(2).filter((a) => a !== "--");
const probeOnly = args.includes("--probe");
const names = args.filter((a) => !a.startsWith("--"));
const chains = (names.length ? names : ["cosmoshub", "osmosis", "neutron"]).map((n) => {
  const c = getChain(n);
  if (!c) throw new Error(`unknown chain ${n}`);
  return c;
});

async function snapshotChain(chain: ChainInfo): Promise<SnapshotEntry | undefined> {
  const client = new ChainClient(chain, { timeoutMs: 60_000 });
  const info = await client.abciInfo();
  if (!info.ok) {
    console.error(`${chain.name}: abci_info failed: ${info.error.message}`);
    return undefined;
  }
  const appVersion = info.value.appVersion || "unknown";
  console.log(`${chain.name}: ${info.value.appName} ${appVersion} at height ${info.value.height}`);

  let files: FileDescriptorProto[] | undefined;
  let source: SnapshotEntry["source"] = "abci_query:cosmos.reflection.v1";
  let height = info.value.height;
  const refl = await fetchReflectionDescriptors(client);
  console.log(`  cosmos.reflection.v1 over abci_query: ${refl.ok ? `yes (${refl.value.set.file.length} files)` : `no (${refl.error.message})`}`);
  if (probeOnly) return undefined;
  if (refl.ok) {
    files = refl.value.set.file;
    height = refl.value.height;
  } else {
    for (const addr of chain.grpc) {
      try {
        console.log(`  trying gRPC server reflection at ${addr}`);
        const g = await gatherViaGrpc(addr, (s) => console.log(s));
        if (g.missing.length) console.log(`  symbols not served: ${g.missing.slice(0, 10).join(", ")}${g.missing.length > 10 ? " ..." : ""}`);
        files = g.files;
        source = "grpc:server-reflection";
        break;
      } catch (e) {
        console.log(`  ${addr} failed: ${String(e)}`);
      }
    }
  }
  if (!files?.length) {
    console.error(`${chain.name}: no descriptor source worked`);
    return undefined;
  }

  // Validate before writing.
  const { report } = buildRegistry(files);
  console.log(
    `  registry: ${report.fileCount} files usable, ${report.dropped.length} dropped, ${report.strippedImports.length} option-only imports stripped`,
  );
  for (const d of report.dropped.slice(0, 10)) console.log(`    dropped ${d.file}: ${d.reason}`);

  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name));
  const bytes = serializeDescriptorSet(sorted);
  const safeVersion = appVersion.replace(/[^0-9A-Za-z._-]/g, "_");
  const file = `${chain.name}-${safeVersion}.binpb`;
  await writeFile(join(SNAPSHOT_DIR, file), bytes);
  return {
    chain: chain.name,
    chainId: chain.chainId,
    appName: info.value.appName,
    appVersion,
    file,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    fileCount: sorted.length,
    bytes: bytes.length,
    source,
    height,
    createdAt: new Date().toISOString(),
  };
}

await mkdir(SNAPSHOT_DIR, { recursive: true });
const manifestPath = join(SNAPSHOT_DIR, "manifest.json");
let manifest: SnapshotManifest = { version: 1, snapshots: [] };
try {
  manifest = JSON.parse(await readFile(manifestPath, "utf8")) as SnapshotManifest;
} catch {
  /* first run */
}
for (const chain of chains) {
  const entry = await snapshotChain(chain);
  if (!entry) continue;
  manifest.snapshots = manifest.snapshots.filter((s) => !(s.chain === entry.chain && s.appVersion === entry.appVersion));
  manifest.snapshots.push(entry);
  console.log(`  wrote ${entry.file} (${(entry.bytes / 1024).toFixed(0)} KiB, ${entry.fileCount} files)`);
}
if (!probeOnly) {
  manifest.snapshots.sort((a, b) => a.chain.localeCompare(b.chain) || a.createdAt.localeCompare(b.createdAt));
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
}
