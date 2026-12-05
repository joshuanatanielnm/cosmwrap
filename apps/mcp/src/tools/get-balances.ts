import type { DescMethod, JsonValue } from "@bufbuild/protobuf";
import { resolveMethod } from "@interchain/core";
import { z } from "zod";
import type { RegistryAsset } from "../chains.js";
import { ToolError, metaShape, type ToolContext, type ToolDef } from "../guard.js";
import type { Schema } from "../services.js";
import { chainArg, chainMeta, findMethod, jsonField, loadSchema, resolveChain, runQuery, schemaInfoSchema } from "./common.js";
import { heightArg, nextKey } from "./query.js";
import { BECH32 } from "./search-txs.js";
import type { ChainInfo } from "@interchain/chains";

const ALL_BALANCES = "/cosmos.bank.v1beta1.Query/AllBalances";
/** ibc-go v8+ exposes Denom; older chains only DenomTrace. Whichever the descriptors have wins. */
const DENOM_METHODS = ["/ibc.applications.transfer.v1.Query/Denom", "/ibc.applications.transfer.v1.Query/DenomTrace"];
const MAX_IBC_LOOKUPS = 30;
const IBC_CONCURRENCY = 6;
const PAGE_LIMIT = "500";

const input = z.object({
  chain: chainArg,
  address: z.string().min(1).describe("Bech32 account address on that chain, e.g. osmo1..."),
  height: heightArg,
  pagination_key: z.string().optional().describe("next_key from a previous call, for accounts with more than 500 denoms."),
});

const balanceSchema = z.object({
  denom: z.string(),
  amount: z.string().describe("Integer amount in base units (e.g. uosmo)."),
  base_denom: z.string().optional().describe("For ibc/ denoms: the denom on its origin chain."),
  path: z.string().optional().describe('For ibc/ denoms: the transfer path, e.g. "transfer/channel-0".'),
  symbol: z.string().optional(),
  decimals: z.number().optional(),
  display_amount: z.string().optional().describe("amount / 10^decimals, when decimals are known from the chain registry."),
});

const output = z.object({
  ...metaShape,
  chain_id: z.string(),
  schema: schemaInfoSchema,
  address: z.string(),
  balances: z.array(balanceSchema),
  next_key: z.string().optional(),
  ibc_method: z.string().nullable().describe("Query used to resolve ibc/ denoms, or null when the chain has none."),
  ibc_unresolved: z.number().describe("ibc/ denoms that could not be resolved (lookup failed or over the limit)."),
});

export const getBalances: ToolDef<typeof input, typeof output> = {
  name: "get_balances",
  title: "Get account balances",
  description: [
    "All bank balances of an address, with ibc/ denoms resolved to their origin denom and transfer path, and symbols and decimals from the chain registry where known.",
    "Use it for \"what does this address hold?\". For a single denom or other bank queries use `query` with /cosmos.bank.v1beta1.Query/Balance.",
    'Example input: {"chain": "osmosis", "address": "osmo1..."}',
  ].join("\n"),
  inputSchema: input,
  outputSchema: output,
  truncationHint: "Page with pagination_key = next_key.",
  async handler(args, ctx) {
    const resolved = await resolveChain(ctx, args.chain);
    const { chain } = resolved;
    const address = args.address.trim();
    if (!BECH32.test(address)) throw new ToolError(`"${args.address}" is not a bech32 address (expected ${chain.bech32Prefix}1...).`);
    if (!address.startsWith(`${chain.bech32Prefix}1`)) {
      throw new ToolError(`${address} is not a ${chain.prettyName} address: ${chain.name} addresses start with "${chain.bech32Prefix}1". Pass the chain the address belongs to.`);
    }
    const schema = await loadSchema(ctx, resolved);
    const method = findMethod(schema, chain, ALL_BALANCES);
    const pagination: Record<string, string> = { limit: PAGE_LIMIT };
    if (args.pagination_key) pagination["key"] = args.pagination_key;
    const height = args.height === undefined ? undefined : String(args.height);
    const [r, assets] = await Promise.all([
      runQuery(ctx, chain, schema, method, { address, pagination }, height),
      registryAssets(ctx, chain),
    ]);
    const raw = jsonField(r.json, "balances");
    const balances: z.input<typeof balanceSchema>[] = Array.isArray(raw)
      ? raw.flatMap((b) => {
          const denom = jsonField(b, "denom");
          const amount = jsonField(b, "amount");
          return typeof denom === "string" && typeof amount === "string" ? [{ denom, amount }] : [];
        })
      : [];

    const denomMethod = DENOM_METHODS.map((p) => resolveMethod(schema.registry, p)).find((m) => m !== undefined);
    const ibc = balances.filter((b) => b.denom.startsWith("ibc/"));
    let unresolved = ibc.length;
    if (denomMethod) {
      const traces = await resolveIbc(ctx, chain, schema, denomMethod, ibc.slice(0, MAX_IBC_LOOKUPS).map((b) => b.denom), height);
      for (const b of ibc) {
        const t = traces.get(b.denom);
        if (!t) continue;
        b.base_denom = t.base;
        if (t.path) b.path = t.path;
        unresolved--;
      }
    }
    for (const b of balances) {
      const a = assets.get(b.denom);
      if (!a) continue;
      if (a.symbol) b.symbol = a.symbol;
      if (typeof a.decimals === "number") {
        b.decimals = a.decimals;
        b.display_amount = shift(b.amount, a.decimals);
      }
    }
    const data: z.input<typeof output> = {
      ...chainMeta(chain),
      height: r.height,
      endpoint: r.endpoint,
      schema: schema.info,
      address,
      balances,
      ibc_method: denomMethod ? `/${denomMethod.parent.typeName}/${denomMethod.name}` : null,
      ibc_unresolved: unresolved,
    };
    const next = nextKey(r.json);
    if (next) data.next_key = next;
    const top = balances
      .slice(0, 5)
      .map((b) => `${b.display_amount ?? b.amount} ${b.symbol ?? b.base_denom ?? b.denom}`)
      .join(", ");
    return {
      data,
      summary: `${address} holds ${balances.length} denom(s) on ${chain.name} at height ${r.height}${top ? `: ${top}${balances.length > 5 ? ", ..." : ""}` : ""}.`,
    };
  },
};

async function registryAssets(ctx: ToolContext, chain: ChainInfo): Promise<Map<string, RegistryAsset>> {
  const out = new Map<string, RegistryAsset>();
  if (chain.name === "devnet") return out;
  const entry = await ctx.services.directory.registryEntry(chain.name);
  if (entry.ok) for (const a of entry.value.assets ?? []) if (a.denom) out.set(a.denom, a);
  return out;
}

async function resolveIbc(
  ctx: ToolContext,
  chain: ChainInfo,
  schema: Schema,
  method: DescMethod,
  denoms: string[],
  height: string | undefined,
): Promise<Map<string, { base: string; path?: string }>> {
  const out = new Map<string, { base: string; path?: string }>();
  const queue = [...denoms];
  const worker = async () => {
    for (let d = queue.shift(); d !== undefined; d = queue.shift()) {
      try {
        const r = await runQuery(ctx, chain, schema, method, { hash: d.slice(4) }, height);
        const t = parseTrace(r.json);
        if (t) out.set(d, t);
      } catch {
        /* leave unresolved */
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(IBC_CONCURRENCY, queue.length) }, worker));
  return out;
}

/** Denom: {denom: {base, trace: [{port_id, channel_id}]}}; DenomTrace: {denom_trace: {path, base_denom}}. */
function parseTrace(json: JsonValue): { base: string; path?: string } | undefined {
  const base = jsonField(json, "denom", "base");
  if (typeof base === "string") {
    const trace = jsonField(json, "denom", "trace");
    const hops = Array.isArray(trace)
      ? trace.map((h) => `${String(jsonField(h, "port_id") ?? "")}/${String(jsonField(h, "channel_id") ?? "")}`)
      : [];
    return hops.length ? { base, path: hops.join("/") } : { base };
  }
  const baseDenom = jsonField(json, "denom_trace", "base_denom");
  if (typeof baseDenom === "string") {
    const path = jsonField(json, "denom_trace", "path");
    return typeof path === "string" && path ? { base: baseDenom, path } : { base: baseDenom };
  }
  return undefined;
}

/** "1234567", 6 -> "1.234567" without floating point. */
export function shift(amount: string, decimals: number): string {
  if (!/^\d+$/.test(amount) || decimals <= 0) return amount;
  const padded = amount.padStart(decimals + 1, "0");
  const int = padded.slice(0, -decimals);
  const frac = padded.slice(-decimals).replace(/0+$/, "");
  return frac ? `${int}.${frac}` : int;
}
