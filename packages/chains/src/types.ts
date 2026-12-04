export type Result<T, E = ChainError> = { ok: true; value: T } | { ok: false; error: E };

export interface ChainError {
  code: "not_found" | "network" | "timeout" | "http" | "invalid_response" | "no_healthy_endpoint";
  message: string;
  endpoint?: string;
}

/** Static description of a chain: enough to reach it and label its data. */
export interface ChainInfo {
  /** chain-registry name (`cosmoshub`, `osmosis`, `neutron`) or `devnet`/`custom`. */
  name: string;
  chainId: string;
  prettyName: string;
  bech32Prefix: string;
  /** CometBFT JSON-RPC base URLs, in preference order. */
  rpc: string[];
  /** grpc-gateway REST base URLs, in preference order (fallback only). */
  rest: string[];
  /** host:port gRPC endpoints (Node-only tools such as the snapshot job). */
  grpc: string[];
  stakingDenom?: string;
  /** chain-registry `codebase.recommended_version`, when known. */
  recommendedVersion?: string;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
