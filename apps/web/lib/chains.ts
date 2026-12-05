import { DEVNET, LAUNCH_CHAINS, type ChainInfo } from "@interchain/chains";
import { z } from "zod";

/** Chains the Decoder offers, in picker order. */
export const CHAINS: readonly ChainInfo[] = [
  LAUNCH_CHAINS.cosmoshub,
  LAUNCH_CHAINS.osmosis,
  LAUNCH_CHAINS.neutron,
  { ...DEVNET, prettyName: "Local devnet" },
];

export const CHAIN_NAMES = CHAINS.map((c) => c.name) as [string, ...string[]];
export const DEFAULT_CHAIN = "cosmoshub";

export const chainSchema = z.enum(CHAIN_NAMES);

export function findChain(name: string | null | undefined): ChainInfo | undefined {
  return CHAINS.find((c) => c.name === name);
}

export function chainLabel(name: string): string {
  return findChain(name)?.prettyName ?? name;
}
