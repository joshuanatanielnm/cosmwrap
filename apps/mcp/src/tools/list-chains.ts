import { z } from "zod";
import { ChainDirectory, REGISTRY_URL } from "../chains.js";
import { metaShape, type ToolDef } from "../guard.js";

const input = z.object({
  search: z
    .string()
    .optional()
    .describe('Case-insensitive filter on name, chain ID, pretty name or token symbol, e.g. "juno" or "atom".'),
  limit: z.number().int().min(1).max(300).default(50).describe("Max chains to return (default 50)."),
  include_inactive: z.boolean().default(false).describe("Also list chains the registry marks as killed or upcoming."),
});

const chainSchema = z.object({
  name: z.string().describe("Chain-registry name; pass this as `chain` to other tools."),
  chain_id: z.string(),
  pretty_name: z.string(),
  bech32_prefix: z.string().optional(),
  native_denom: z.string().optional(),
  symbol: z.string().optional(),
  status: z.string().optional(),
  app_version: z.string().optional(),
  launch_chain: z.boolean().describe("True for chains with bundled descriptors and curated endpoints (best support)."),
});

const output = z.object({
  ...metaShape,
  total: z.number().describe("Chains matching the search before the limit."),
  chains: z.array(chainSchema),
  registry_error: z.string().optional().describe("Set when the chain registry could not be reached; only launch chains are listed."),
});

export const listChains: ToolDef<typeof input, typeof output> = {
  name: "list_chains",
  title: "List Cosmos chains",
  description: [
    "List Cosmos chains this server can read: the launch chains (Cosmos Hub, Osmosis, Neutron, local devnet) first, then every mainnet in the Cosmos chain registry (via chains.cosmos.directory).",
    "Use it to find the `chain` name to pass to the other tools, or to check a chain ID. Launch chains have the best support; other chains work best-effort through live reflection.",
    'Example input: {"search": "juno"}',
  ].join("\n"),
  inputSchema: input,
  outputSchema: output,
  truncationHint: "Pass a narrower `search` or a smaller `limit`.",
  async handler(args, { services }) {
    const q = args.search?.trim().toLowerCase();
    const matches = (...fields: (string | undefined)[]) => !q || fields.some((f) => f?.toLowerCase().includes(q));
    const launch = ChainDirectory.launchChains()
      .filter((c) => matches(c.name, c.chainId, c.prettyName, c.stakingDenom))
      .map((c) => {
        const out: z.input<typeof chainSchema> = {
          name: c.name,
          chain_id: c.chainId,
          pretty_name: c.prettyName,
          bech32_prefix: c.bech32Prefix,
          launch_chain: true,
        };
        if (c.stakingDenom) out.native_denom = c.stakingDenom;
        return out;
      });
    const launchNames = new Set(ChainDirectory.launchChains().map((c) => c.name));
    const list = await services.directory.registryList();
    const rest: z.input<typeof chainSchema>[] = [];
    if (list.ok) {
      for (const c of list.value) {
        if (launchNames.has(c.name)) {
          const l = launch.find((x) => x.name === c.name);
          if (l) {
            if (c.symbol) l.symbol = c.symbol;
            if (c.versions?.application_version) l.app_version = c.versions.application_version;
          }
          continue;
        }
        if (!args.include_inactive && c.status && c.status !== "live") continue;
        if (!matches(c.name, c.chain_id, c.pretty_name, c.symbol)) continue;
        const out: z.input<typeof chainSchema> = {
          name: c.name,
          chain_id: c.chain_id ?? "",
          pretty_name: c.pretty_name ?? c.name,
          launch_chain: false,
        };
        if (c.bech32_prefix) out.bech32_prefix = c.bech32_prefix;
        if (c.denom) out.native_denom = c.denom;
        if (c.symbol) out.symbol = c.symbol;
        if (c.status) out.status = c.status;
        if (c.versions?.application_version) out.app_version = c.versions.application_version;
        rest.push(out);
      }
    }
    const all = [...launch, ...rest];
    const chains = all.slice(0, args.limit);
    const data: z.input<typeof output> = {
      chain: "chain-registry",
      height: null,
      endpoint: `${REGISTRY_URL}/`,
      total: all.length,
      chains,
    };
    if (!list.ok) data.registry_error = `${list.error}. Only launch chains are listed.`;
    const more = all.length > chains.length ? ` (showing ${chains.length}; raise limit or refine search)` : "";
    return { data, summary: `${all.length} chain(s)${q ? ` matching "${args.search}"` : ""}${more}.` };
  },
};
