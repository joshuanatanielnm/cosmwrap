import type { ChainInfo } from "./types.js";

const directoryRpc = (name: string) => `https://rpc.cosmos.directory/${name}`;
const directoryRest = (name: string) => `https://rest.cosmos.directory/${name}`;

/**
 * Launch chains. cosmos.directory proxies come first; a couple of registry
 * endpoints follow as failover. Live registry data can refresh these via
 * `fetchRegistryChain`.
 */
export const LAUNCH_CHAINS: Record<"cosmoshub" | "osmosis" | "neutron", ChainInfo> = {
  cosmoshub: {
    name: "cosmoshub",
    chainId: "cosmoshub-4",
    prettyName: "Cosmos Hub",
    bech32Prefix: "cosmos",
    rpc: [directoryRpc("cosmoshub"), "https://cosmos-rpc.publicnode.com:443"],
    rest: [directoryRest("cosmoshub"), "https://cosmos-rest.publicnode.com"],
    grpc: ["cosmos-grpc.publicnode.com:443"],
    stakingDenom: "uatom",
  },
  osmosis: {
    name: "osmosis",
    chainId: "osmosis-1",
    prettyName: "Osmosis",
    bech32Prefix: "osmo",
    rpc: [directoryRpc("osmosis"), "https://osmosis-rpc.publicnode.com:443"],
    rest: [directoryRest("osmosis"), "https://osmosis-rest.publicnode.com"],
    grpc: ["osmosis-grpc.publicnode.com:443"],
    stakingDenom: "uosmo",
  },
  neutron: {
    name: "neutron",
    chainId: "neutron-1",
    prettyName: "Neutron",
    bech32Prefix: "neutron",
    rpc: [directoryRpc("neutron"), "https://neutron-rpc.publicnode.com:443"],
    rest: [directoryRest("neutron"), "https://neutron-rest.publicnode.com"],
    grpc: ["grpc.neutron.solva.solutions:443", "neutron.lavenderfive.com:443", "neutron-grpc.publicnode.com:443"],
    stakingDenom: "untrn",
  },
};

export type LaunchChainName = keyof typeof LAUNCH_CHAINS;

/** A local or custom chain reached by explicit URLs (e.g. the Docker devnet). */
export function customChain(opts: {
  rpc: string;
  rest?: string;
  grpc?: string;
  chainId?: string;
  name?: string;
  bech32Prefix?: string;
}): ChainInfo {
  return {
    name: opts.name ?? "custom",
    chainId: opts.chainId ?? "unknown",
    prettyName: opts.name ?? "Custom chain",
    bech32Prefix: opts.bech32Prefix ?? "cosmos",
    rpc: [stripSlash(opts.rpc)],
    rest: opts.rest ? [stripSlash(opts.rest)] : [],
    grpc: opts.grpc ? [opts.grpc] : [],
  };
}

/** The Docker devnet from tools/devnet (simd defaults). */
export const DEVNET: ChainInfo = customChain({
  name: "devnet",
  rpc: "http://localhost:26657",
  rest: "http://localhost:1317",
  grpc: "localhost:9090",
  chainId: "interchain-devnet-1",
  bech32Prefix: "cosmos",
});

export function getChain(name: string): ChainInfo | undefined {
  if (name === "devnet") return DEVNET;
  return (LAUNCH_CHAINS as Record<string, ChainInfo>)[name];
}

export function stripSlash(url: string): string {
  return url.replace(/\/+$/, "");
}
