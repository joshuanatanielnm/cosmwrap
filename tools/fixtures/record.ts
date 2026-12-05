// Record real txs as golden-test fixtures (committed, so tests run offline).
//
//   pnpm record-fixtures <chain> <hash> [<hash>...]      record specific txs
//   pnpm record-fixtures <chain> --auto [--target 20]    pick a diverse set from tx_search + recent blocks
//
// Writes packages/core/test/fixtures/<chain>/<name>.b64 (TxRaw base64) and
// <name>.meta.json, and updates <chain>/index.json. Goldens are written by
// `UPDATE_GOLDEN=1 pnpm --filter @interchain/core test`.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getChain } from "@interchain/chains";
import { ChainClient, toBase64, txHash, type TxResult } from "@interchain/transport";
import { decodeTx } from "@interchain/core";
import { FIXTURE_DIR, loadSchema } from "../lib/node-schemas.js";

const args = process.argv.slice(2).filter((a) => a !== "--");
const chainName = args[0];
if (!chainName) throw new Error("usage: record <chain> (--auto | <hash>...)");
const chain = getChain(chainName);
if (!chain) throw new Error(`unknown chain ${chainName}`);
const auto = args.includes("--auto");
const targetIdx = args.indexOf("--target");
const target = targetIdx >= 0 ? Number(args[targetIdx + 1]) : 20;
const maxBlocksIdx = args.indexOf("--max-blocks");
const maxBlocks = maxBlocksIdx >= 0 ? Number(args[maxBlocksIdx + 1]) : 400;
const perSigIdx = args.indexOf("--per-signature");
const perSignature = perSigIdx >= 0 ? Number(args[perSigIdx + 1]) : 1;
const valueFlags = new Set(["--target", "--max-blocks", "--per-signature"]);
const hashes = args.slice(1).filter((a, i, all) => !a.startsWith("--") && !valueFlags.has(all[i - 1] ?? ""));

const client = new ChainClient(chain, { timeoutMs: 20_000 });
const schema = await loadSchema(chain.name);
const dir = join(FIXTURE_DIR, chain.name);
await mkdir(dir, { recursive: true });

interface IndexEntry {
  name: string;
  hash: string;
  height: string;
  code: number;
  messageTypes: string[];
}
const indexPath = join(dir, "index.json");
let index: IndexEntry[] = [];
try {
  index = JSON.parse(await readFile(indexPath, "utf8")) as IndexEntry[];
} catch {
  /* new chain */
}
const have = new Set(index.map((e) => e.hash));

/** Messages that the week-1 bar asks us to cover, per chain. */
const WANTED: Record<string, string[]> = {
  common: [
    "/cosmos.bank.v1beta1.MsgSend",
    "/ibc.applications.transfer.v1.MsgTransfer",
    "/cosmos.authz.v1beta1.MsgExec",
    "/cosmos.gov.v1.MsgSubmitProposal",
    "/cosmos.gov.v1beta1.MsgSubmitProposal",
    "/cosmos.gov.v1.MsgVote",
    "/cosmos.staking.v1beta1.MsgDelegate",
    "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward",
    "/ibc.core.channel.v1.MsgRecvPacket",
    "/cosmwasm.wasm.v1.MsgExecuteContract",
  ],
  osmosis: [
    "/osmosis.poolmanager.v1beta1.MsgSwapExactAmountIn",
    "/osmosis.poolmanager.v1beta1.MsgSplitRouteSwapExactAmountIn",
    "/osmosis.concentratedliquidity.v1beta1.MsgCreatePosition",
    "/osmosis.gamm.v1beta1.MsgJoinPool",
  ],
  neutron: [
    "/neutron.dex.MsgPlaceLimitOrder",
    "/neutron.dex.MsgDeposit",
    "/neutron.dex.MsgWithdrawal",
    "/neutron.dex.MsgMultiHopSwap",
    "/neutron.interchainqueries.MsgSubmitQueryResult",
    "/neutron.interchaintxs.v1.MsgSubmitTx",
    "/neutron.coinfactory.v1beta1.MsgMint",
    "/osmosis.tokenfactory.v1beta1.MsgMint",
    "/cosmwasm.wasm.v1.MsgInstantiateContract",
    "/cosmos.staking.v1beta1.MsgUndelegate",
    "/cosmos.feegrant.v1beta1.MsgGrantAllowance",
    "/cosmos.authz.v1beta1.MsgGrant",
  ],
};

function label(types: string[], code: number): string {
  const short = (t: string) => (t.split(".").pop() ?? t).replace(/^Msg/, "").replace(/[^A-Za-z0-9]/g, "");
  const uniq = [...new Set(types.map(short))];
  let s = uniq.slice(0, 2).join("-").toLowerCase() || "empty";
  if (types.length > 1) s = `multi${types.length}-${s}`;
  if (code !== 0) s = `failed-${s}`;
  return s;
}

const recorded: string[] = [];
async function record(tx: TxResult): Promise<boolean> {
  if (have.has(tx.hash)) return false;
  if ((await txHash(tx.txBytes)) !== tx.hash) throw new Error(`hash mismatch for ${tx.hash}`);
  const d = await decodeTx(tx.txBytes, schema.registry);
  if (!d.ok) {
    console.log(`  skip ${tx.hash}: ${d.error}`);
    return false;
  }
  const base = label(d.value.messageTypes, tx.code);
  let name = base;
  for (let i = 2; index.some((e) => e.name === name); i++) name = `${base}-${i}`;
  await writeFile(join(dir, `${name}.b64`), toBase64(tx.txBytes) + "\n");
  const meta = {
    chain: chain!.name,
    chainId: chain!.chainId,
    hash: tx.hash,
    height: tx.height,
    code: tx.code,
    codespace: tx.codespace,
    gasWanted: tx.gasWanted,
    gasUsed: tx.gasUsed,
    messageTypes: d.value.messageTypes,
    appVersion: schema.appVersion,
    endpoint: tx.endpoint,
    recordedAt: new Date().toISOString(),
  };
  await writeFile(join(dir, `${name}.meta.json`), JSON.stringify(meta, null, 2) + "\n");
  index.push({ name, hash: tx.hash, height: tx.height, code: tx.code, messageTypes: d.value.messageTypes });
  have.add(tx.hash);
  recorded.push(name);
  console.log(`  + ${name} ${tx.hash} (${d.value.messageTypes.join(", ")}${d.value.unknownFieldCount ? `, ${d.value.unknownFieldCount} UNKNOWN` : ""})`);
  return true;
}

if (!auto) {
  for (const h of hashes) {
    const r = await client.getTx(h);
    if (!r.ok) console.log(`  ${h}: ${r.error.message}`);
    else await record(r.value);
  }
} else {
  const signatures = new Map<string, number>();
  for (const e of index) {
    const sig = `${e.code === 0 ? "ok" : "fail"}:${[...new Set(e.messageTypes)].sort().join(",")}:${e.messageTypes.length > 1}`;
    signatures.set(sig, (signatures.get(sig) ?? 0) + 1);
  }
  const sigOf = async (tx: TxResult) => {
    const d = await decodeTx(tx.txBytes, schema.registry);
    const types = d.ok ? d.value.messageTypes : [];
    return `${tx.code === 0 ? "ok" : "fail"}:${[...new Set(types)].sort().join(",")}:${types.length > 1}`;
  };
  const consider = async (tx: TxResult) => {
    if (index.length >= target) return;
    const sig = await sigOf(tx);
    if ((signatures.get(sig) ?? 0) >= perSignature) return;
    if (await record(tx)) signatures.set(sig, (signatures.get(sig) ?? 0) + 1);
  };

  // 1) Targeted searches for message types we must cover.
  for (const action of [...WANTED.common!, ...(WANTED[chain.name] ?? [])]) {
    if (index.length >= target) break;
    const r = await client.txSearch(`message.action='${action}'`, { perPage: 3, orderBy: "desc", timeoutMs: 25_000 });
    if (!r.ok) {
      console.log(`  tx_search ${action}: ${r.error.message.slice(0, 120)}`);
      continue;
    }
    for (const tx of r.value.txs) await consider(tx);
  }
  // 2) Scan recent blocks for anything else (multi-msg, failed, chain-specific).
  const latest = await client.blockTxs();
  if (latest.ok) {
    let h = Number(latest.value.height);
    for (let i = 0; i < maxBlocks && index.length < target; i++, h--) {
      const b = await client.blockTxs(h);
      if (!b.ok) continue;
      for (const bytes of b.value.txs) {
        if (index.length >= target) break;
        const hash = await txHash(bytes);
        if (have.has(hash)) continue;
        // Quick pre-filter on signature before the extra RPC call.
        const d = await decodeTx(bytes, schema.registry);
        if (!d.ok) continue;
        const r = await client.getTx(hash);
        if (r.ok) await consider(r.value);
      }
    }
  }
}

index.sort((a, b) => a.name.localeCompare(b.name));
await writeFile(indexPath, JSON.stringify(index, null, 2) + "\n");
console.log(`${chain.name}: ${recorded.length} new, ${index.length} total fixtures in ${dir}`);
