import { checkRpcHealth } from "@interchain/chains";
import { z } from "zod";
import { ToolError, metaShape, type ToolDef } from "../guard.js";
import { chainArg, chainMeta, resolveChain } from "./common.js";

const MAX_HEALTH_CHECKS = 6;
const MAX_NATIVE_DENOMS = 25;

const input = z.object({ chain: chainArg });

const output = z.object({
  ...metaShape,
  chain_id: z.string(),
  pretty_name: z.string(),
  bech32_prefix: z.string(),
  app_name: z.string(),
  app_version: z.string(),
  latest_block_time: z.string().optional(),
  rpc_endpoints: z.array(
    z.object({
      url: z.string(),
      healthy: z.boolean(),
      latest_height: z.string().optional(),
      error: z.string().optional(),
    }),
  ),
  healthy_endpoints: z.array(z.string()),
  staking_denom: z.string().optional(),
  native_denoms: z
    .array(z.object({ denom: z.string(), symbol: z.string().optional(), decimals: z.number().optional() }))
    .describe("Native (non-IBC) assets from the chain registry; the staking denom when the registry is unreachable."),
  descriptors: z.object({
    bundled_snapshot: z.string().nullable().describe("App version of the bundled descriptor snapshot, if any."),
    matches_app_version: z.boolean(),
  }),
});

export const chainInfo: ToolDef<typeof input, typeof output> = {
  name: "chain_info",
  title: "Chain status",
  description: [
    "Live status of one chain: latest block height and time, app name and version, which RPC endpoints are healthy, the staking denom and native token denoms.",
    "Use it to check a chain is reachable, which app version runs (and whether bundled descriptors match), or to learn native denoms before get_balances or query.",
    'Example input: {"chain": "osmosis"}',
  ].join("\n"),
  inputSchema: input,
  outputSchema: output,
  async handler(args, ctx) {
    const { services } = ctx;
    const { chain, launch } = await resolveChain(ctx, args.chain);
    const [info, health, entry, snapshot] = await Promise.all([
      services.client(chain).abciInfo({ signal: ctx.signal }),
      Promise.all(
        chain.rpc.slice(0, MAX_HEALTH_CHECKS).map((url) => checkRpcHealth(url, { fetch: services.fetch, timeoutMs: 3_000, now: services.now })),
      ),
      chain.name === "devnet" ? undefined : services.directory.registryEntry(chain.name),
      services.snapshotFor(chain.name),
    ]);
    if (!info.ok) {
      throw new ToolError(`${chain.name} is unreachable: every RPC endpoint failed (${info.error.message}). Tried: ${chain.rpc.slice(0, MAX_HEALTH_CHECKS).join(", ")}.`);
    }
    const rpcEndpoints = health.map((h) => {
      const e: { url: string; healthy: boolean; latest_height?: string; error?: string } = { url: h.url, healthy: h.healthy };
      if (h.latestHeight) e.latest_height = h.latestHeight;
      if (h.error) e.error = h.error;
      return e;
    });
    const native: { denom: string; symbol?: string; decimals?: number }[] = [];
    if (entry?.ok) {
      for (const a of entry.value.assets ?? []) {
        if (!a.denom || a.denom.startsWith("ibc/")) continue;
        const d: (typeof native)[number] = { denom: a.denom };
        if (a.symbol) d.symbol = a.symbol;
        if (typeof a.decimals === "number") d.decimals = a.decimals;
        native.push(d);
        if (native.length >= MAX_NATIVE_DENOMS) break;
      }
    }
    if (!native.length && chain.stakingDenom) native.push({ denom: chain.stakingDenom });
    const latestTime = health.find((h) => h.url === info.value.endpoint)?.latestBlockTime ?? health.find((h) => h.latestBlockTime)?.latestBlockTime;
    const data: z.input<typeof output> = {
      ...chainMeta(chain),
      height: info.value.height,
      endpoint: info.value.endpoint,
      pretty_name: chain.prettyName,
      bech32_prefix: chain.bech32Prefix,
      app_name: info.value.appName,
      app_version: info.value.appVersion,
      rpc_endpoints: rpcEndpoints,
      healthy_endpoints: rpcEndpoints.filter((e) => e.healthy).map((e) => e.url),
      native_denoms: native,
      descriptors: {
        bundled_snapshot: snapshot?.appVersion ?? null,
        matches_app_version: snapshot?.appVersion === info.value.appVersion,
      },
    };
    if (latestTime) data.latest_block_time = latestTime;
    if (chain.stakingDenom) data.staking_denom = chain.stakingDenom;
    const healthy = data.healthy_endpoints.length;
    return {
      data,
      summary: `${chain.prettyName} (${chain.chainId}) at height ${info.value.height}, ${info.value.appName} ${info.value.appVersion}; ${healthy}/${rpcEndpoints.length} RPC endpoints healthy${launch ? "" : " (registry chain, best-effort support)"}.`,
    };
  },
};
