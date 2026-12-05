// Week-1 gate: decode a tx by hash, end to end (transport -> schemas -> core).
//
//   pnpm decode <txhash> [--chain cosmoshub|osmosis|neutron|devnet] [--offline] [--json] [--tree]
//
// Without --chain, the chain is taken from the recorded fixtures index, or
// each launch chain is tried in turn. --offline decodes the recorded fixture
// bytes instead of fetching from the chain.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getChain, LAUNCH_CHAINS } from "@interchain/chains";
import { ChainClient, normalizeHash, type TxResult } from "@interchain/transport";
import { decodeTx, fromBase64, txHash, type DecodeNode } from "@interchain/core";
import { FIXTURE_DIR, loadSchema } from "../lib/node-schemas.js";

const args = process.argv.slice(2).filter((a) => a !== "--");
const flag = (n: string) => args.includes(`--${n}`);
const opt = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const hashArg = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--chain");
const hash = hashArg ? normalizeHash(hashArg) : undefined;
if (!hash) {
  console.error("usage: pnpm decode <txhash> [--chain <name>] [--offline] [--json] [--tree]");
  process.exit(2);
}

async function fixtureChain(h: string): Promise<{ chain: string; name: string } | undefined> {
  for (const chain of ["cosmoshub", "osmosis", "neutron", "devnet"]) {
    try {
      const index = JSON.parse(await readFile(join(FIXTURE_DIR, chain, "index.json"), "utf8")) as { name: string; hash: string }[];
      const e = index.find((x) => x.hash === h);
      if (e) return { chain, name: e.name };
    } catch {
      /* no fixtures for chain */
    }
  }
  return undefined;
}

const started = performance.now();
const known = await fixtureChain(hash);
const chainName = opt("chain") ?? known?.chain;
let bytes: Uint8Array | undefined;
let tx: TxResult | undefined;
let chain = chainName ? getChain(chainName) : undefined;

if (flag("offline")) {
  if (!known) throw new Error("--offline needs a recorded fixture for this hash");
  chain = getChain(known.chain);
  bytes = fromBase64((await readFile(join(FIXTURE_DIR, known.chain, `${known.name}.b64`), "utf8")).trim());
} else {
  const candidates = chain ? [chain] : Object.values(LAUNCH_CHAINS);
  for (const c of candidates) {
    const r = await new ChainClient(c).getTx(hash);
    if (r.ok) {
      chain = c;
      tx = r.value;
      bytes = r.value.txBytes;
      break;
    }
    console.error(`${c.name}: ${r.error.message}`);
  }
}
if (!chain || !bytes) {
  console.error("Tx not found");
  process.exit(1);
}

const fetched = performance.now();
const schema = await loadSchema(chain.name);
const loaded = performance.now();
const r = await decodeTx(bytes, schema.registry);
const decoded = performance.now();
if (!r.ok) {
  console.error(`Decode failed: ${r.error}`);
  process.exit(1);
}
if ((await txHash(bytes)) !== hash) console.error("warning: bytes do not hash to the requested hash");

if (flag("json")) {
  console.log(JSON.stringify({ chain: chain.name, height: tx?.height, code: tx?.code, hash: r.value.hash, tx: r.value.json }, null, 2));
} else {
  console.log(`${chain.prettyName} tx ${r.value.hash}`);
  if (tx) console.log(`height ${tx.height} | code ${tx.code}${tx.code ? ` (${tx.codespace})` : ""} | gas ${tx.gasUsed}/${tx.gasWanted} | via ${tx.endpoint}`);
  console.log(`schema ${schema.source} ${schema.appVersion}${schema.exactVersion ? "" : " (version mismatch)"}`);
  console.log(`messages: ${r.value.messageTypes.join(", ")}`);
  console.log(`unknown fields: ${r.value.unknownFieldCount}${r.value.issues.length ? ` | issues: ${r.value.issues.map((i) => `${i.kind} at ${i.path}`).join("; ")}` : ""}`);
  console.log(
    `timing: fetch ${(fetched - started).toFixed(0)}ms, schema ${(loaded - fetched).toFixed(0)}ms, decode ${(decoded - loaded).toFixed(1)}ms`,
  );
  if (flag("tree")) printTree(r.value.tree);
  else console.log(JSON.stringify(r.value.json, null, 2));
}

function printTree(n: DecodeNode, indent = "") {
  const v = n.value !== undefined ? `: ${String(n.value).slice(0, 100)}` : "";
  const t = n.typeName ? ` <${n.typeName}>` : "";
  const h = n.hint ? `  # ${n.hint}` : "";
  console.log(`${indent}${n.name}${t}${v}${h}`);
  for (const c of n.children ?? []) printTree(c, `${indent}  `);
}
