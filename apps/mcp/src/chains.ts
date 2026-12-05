// Turns what a user or model typed ("osmosis", "osmosis-1", "juno") into a ChainInfo.
import { DEVNET, LAUNCH_CHAINS, registryToChainInfo, type ChainInfo, type FetchLike } from "@interchain/chains";
import { getJson } from "@interchain/transport";

export const REGISTRY_URL = "https://chains.cosmos.directory";

/** One entry of the chains.cosmos.directory list (only the fields we use). */
export interface RegistryListEntry {
  name: string;
  chain_name?: string;
  chain_id?: string;
  pretty_name?: string;
  network_type?: string;
  status?: string;
  bech32_prefix?: string;
  symbol?: string;
  denom?: string;
  decimals?: number;
  versions?: { application_version?: string };
}

export interface RegistryAsset {
  denom?: string;
  symbol?: string;
  decimals?: number;
  name?: string;
}

/** A chain's full chain-registry entry as served by chains.cosmos.directory/<name>. */
export interface RegistryChainEntry {
  chain_name?: string;
  chain_id?: string;
  pretty_name?: string;
  bech32_prefix?: string;
  codebase?: { recommended_version?: string };
  staking?: { staking_tokens?: { denom?: string }[] };
  apis?: Record<"rpc" | "rest" | "grpc", { address?: string }[] | undefined>;
  assets?: RegistryAsset[];
}

export interface ResolvedChain {
  chain: ChainInfo;
  /** Launch chains (and devnet) ship descriptor snapshots and curated endpoints. */
  launch: boolean;
}

export type Resolve = { ok: true; value: ResolvedChain } | { ok: false; error: string };

const ALIASES: Record<string, string> = {
  hub: "cosmoshub",
  cosmos: "cosmoshub",
  gaia: "cosmoshub",
  "cosmos-hub": "cosmoshub",
  osmo: "osmosis",
  ntrn: "neutron",
  local: "devnet",
  localnet: "devnet",
};

const TTL_MS = 60 * 60_000;

interface Cached<T> {
  at: number;
  value: Promise<T>;
}

export class ChainDirectory {
  private list: Cached<{ ok: true; value: RegistryListEntry[] } | { ok: false; error: string }> | undefined;
  private readonly entries = new Map<string, Cached<{ ok: true; value: RegistryChainEntry } | { ok: false; error: string; notFound: boolean }>>();
  private readonly resolved = new Map<string, Cached<Resolve>>();

  constructor(
    private readonly opts: { fetch: FetchLike; timeoutMs: number; now: () => number },
  ) {}

  /** Launch chains plus devnet, in display order. */
  static launchChains(): ChainInfo[] {
    return [LAUNCH_CHAINS.cosmoshub, LAUNCH_CHAINS.osmosis, LAUNCH_CHAINS.neutron, DEVNET];
  }

  /** Match a launch chain by registry name, chain ID or alias. */
  static launchChain(input: string): ChainInfo | undefined {
    const key = ALIASES[input] ?? input;
    return ChainDirectory.launchChains().find((c) => c.name === key || c.chainId === key);
  }

  private cached<T>(map: Map<string, Cached<T>>, key: string, make: () => Promise<T>, ok: (v: T) => boolean): Promise<T> {
    const hit = map.get(key);
    if (hit && this.opts.now() - hit.at < TTL_MS) return hit.value;
    const value = make();
    map.set(key, { at: this.opts.now(), value });
    // Do not keep failures around.
    void value.then((v) => !ok(v) && map.delete(key));
    return value;
  }

  /** Every chain in the chain registry (mainnets, via chains.cosmos.directory). */
  registryList(): Promise<{ ok: true; value: RegistryListEntry[] } | { ok: false; error: string }> {
    if (this.list && this.opts.now() - this.list.at < TTL_MS) return this.list.value;
    const value = this.fetchJson(`${REGISTRY_URL}/`).then((r) => {
      if (!r.ok) return r;
      const chains = (r.value as { chains?: RegistryListEntry[] }).chains;
      return Array.isArray(chains)
        ? { ok: true as const, value: chains.filter((c) => typeof c?.name === "string") }
        : { ok: false as const, error: "chain registry list has no chains" };
    });
    this.list = { at: this.opts.now(), value };
    void value.then((v) => {
      if (!v.ok) this.list = undefined;
    });
    return value;
  }

  /** A chain's chain-registry entry (endpoints, staking denom, assets). */
  registryEntry(name: string) {
    return this.cached(
      this.entries,
      name,
      async () => {
        const r = await this.fetchJson(`${REGISTRY_URL}/${encodeURIComponent(name)}`);
        if (!r.ok) return { ok: false as const, error: r.error, notFound: r.notFound };
        const chain = (r.value as { chain?: RegistryChainEntry }).chain;
        if (!chain?.chain_id || !chain.chain_name) return { ok: false as const, error: "registry entry has no chain_id", notFound: false };
        return { ok: true as const, value: chain };
      },
      (v) => v.ok,
    );
  }

  /**
   * Resolve a chain-registry name, chain ID, pretty name or alias. Launch
   * chains and devnet resolve offline; anything else goes through the registry.
   */
  resolve(input: string): Promise<Resolve> {
    const key = input.trim().toLowerCase();
    if (!key) return Promise.resolve({ ok: false, error: "chain is empty. Pass a chain-registry name like \"osmosis\" or a chain ID like \"osmosis-1\"." });
    const launch = ChainDirectory.launchChain(key);
    if (launch) return Promise.resolve({ ok: true, value: { chain: launch, launch: true } });
    return this.cached(this.resolved, key, () => this.resolveRegistry(key), (v) => v.ok);
  }

  private async resolveRegistry(key: string): Promise<Resolve> {
    const looksLikeId = /-\d+$/.test(key);
    if (!looksLikeId) {
      const direct = await this.registryEntry(key);
      if (direct.ok) return { ok: true, value: { chain: registryToChainInfo(direct.value), launch: false } };
      if (!direct.notFound) return { ok: false, error: `Could not reach the chain registry for "${key}": ${direct.error}` };
    }
    const list = await this.registryList();
    if (!list.ok) return { ok: false, error: `Could not reach the chain registry to look up "${key}": ${list.error}` };
    const match = list.value.find(
      (c) => c.chain_id?.toLowerCase() === key || c.name === key || c.pretty_name?.toLowerCase() === key,
    );
    if (!match) {
      return {
        ok: false,
        error: `Unknown chain "${key}". Call list_chains with a search term to find its chain-registry name (mainnets only; testnets are not supported).`,
      };
    }
    const entry = await this.registryEntry(match.name);
    if (!entry.ok) return { ok: false, error: `Could not load the chain registry entry for ${match.name}: ${entry.error}` };
    return { ok: true, value: { chain: registryToChainInfo(entry.value), launch: false } };
  }

  private async fetchJson(url: string): Promise<{ ok: true; value: unknown } | { ok: false; error: string; notFound: boolean }> {
    const r = await getJson(url, { fetch: this.opts.fetch, timeoutMs: this.opts.timeoutMs });
    if (r.ok) return r;
    return { ok: false, error: r.error.message, notFound: /HTTP 404/.test(r.error.message) };
  }
}
