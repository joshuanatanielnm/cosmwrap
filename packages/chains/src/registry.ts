import type { ChainInfo, FetchLike, Result } from "./types.js";
import { stripSlash } from "./launch-chains.js";

interface RegistryChainJson {
  chain_name?: string;
  chain_id?: string;
  pretty_name?: string;
  bech32_prefix?: string;
  codebase?: { recommended_version?: string };
  staking?: { staking_tokens?: { denom?: string }[] };
  apis?: Record<"rpc" | "rest" | "grpc", { address?: string }[] | undefined>;
}

/**
 * Fetch a chain's chain-registry entry through chains.cosmos.directory and
 * turn it into a ChainInfo, cosmos.directory proxies first.
 */
export async function fetchRegistryChain(
  name: string,
  opts: { fetch?: FetchLike; signal?: AbortSignal } = {},
): Promise<Result<ChainInfo>> {
  const f = opts.fetch ?? globalThis.fetch;
  const url = `https://chains.cosmos.directory/${encodeURIComponent(name)}`;
  let body: unknown;
  try {
    const res = await f(url, opts.signal ? { signal: opts.signal } : {});
    if (res.status === 404) return { ok: false, error: { code: "not_found", message: `Unknown chain ${name}` } };
    if (!res.ok) return { ok: false, error: { code: "http", message: `HTTP ${res.status}`, endpoint: url } };
    body = await res.json();
  } catch (e) {
    return { ok: false, error: { code: "network", message: String(e), endpoint: url } };
  }
  const chain = (body as { chain?: RegistryChainJson }).chain;
  if (!chain?.chain_id || !chain.chain_name) {
    return { ok: false, error: { code: "invalid_response", message: "Registry entry has no chain_id", endpoint: url } };
  }
  return { ok: true, value: registryToChainInfo(chain) };
}

export function registryToChainInfo(chain: RegistryChainJson): ChainInfo {
  const name = chain.chain_name ?? "unknown";
  const list = (k: "rpc" | "rest" | "grpc") =>
    (chain.apis?.[k] ?? []).map((a) => a.address).filter((a): a is string => !!a);
  const info: ChainInfo = {
    name,
    chainId: chain.chain_id ?? "unknown",
    prettyName: chain.pretty_name ?? name,
    bech32Prefix: chain.bech32_prefix ?? "cosmos",
    rpc: [`https://rpc.cosmos.directory/${name}`, ...list("rpc").map(stripSlash)],
    rest: [`https://rest.cosmos.directory/${name}`, ...list("rest").map(stripSlash)],
    grpc: list("grpc").map((g) => g.replace(/^https?:\/\//, "")),
  };
  const denom = chain.staking?.staking_tokens?.[0]?.denom;
  if (denom) info.stakingDenom = denom;
  if (chain.codebase?.recommended_version) info.recommendedVersion = chain.codebase.recommended_version;
  return info;
}
