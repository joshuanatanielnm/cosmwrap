---
name: cosmos-chains
description: Talking to Cosmos chains for packages/chains, packages/transport and packages/schemas - chain-registry, cosmos.directory endpoints, CometBFT abci_query, tx lookup, REST fallback, cosmos.reflection.v1 descriptor discovery. Use when fetching anything from a live chain.
---

# Cosmos chains and transport

Launch chains: **Cosmos Hub, Osmosis, Neutron, local devnet** (custom RPC URL). Others are best effort via live reflection.

## Endpoints (packages/chains)
- Chain metadata from chain-registry (`chain.json`: `chain_id`, `bech32_prefix`, `apis.rpc/rest/grpc`, `codebase.recommended_version`, fees/staking denoms; `assetlist.json` for denoms).
- Prefer cosmos.directory proxies (`rpc.cosmos.directory/<chain>`, `rest.cosmos.directory/<chain>`) as first choice, then registry endpoints.
- Health check = `/status` on RPC (not catching_up, recent block time). Fail over on timeout/5xx/429. Cache healthy endpoint per chain for a few minutes. Every response reports which endpoint and height were used.
- Everything must work from the browser: respect CORS; if an endpoint lacks CORS, mark it unusable for web, not broken.

## Queries (packages/transport)
- Primary: CometBFT JSON-RPC `abci_query` with `path` = gRPC method path (`/cosmos.bank.v1beta1.Query/Balance`), `data` = hex of the protobuf-encoded request, optional `height`. Response `value` is base64 protobuf; decode with the method's output type. Check `response.code` (non-zero = error with `log`).
- Tx by hash: RPC `tx?hash=0x<HEX>` returns base64 TxRaw + events; fallback REST `/cosmos/tx/v1beta1/txs/{hash}`.
- Tx search: RPC `tx_search` with event query, `per_page` capped at 20.
- REST (grpc-gateway) is a fallback only; it returns JSON, so it bypasses the decoder.
- Native gRPC and gRPC-web are not available in the browser (SDK removed built-in gRPC-web). Anything that needs gRPC goes through a small server function.
- Timeouts: 10s default, abortable via `AbortSignal`. No retries on 4xx except 429.

## Descriptors (packages/schemas)
Discovery order: 1) prebuilt snapshot (`.binpb`, keyed by chain + app version) 2) `cosmos.reflection.v1.ReflectionService/FileDescriptors` via abci_query if routed, else via the server proxy 3) Buf registry module 4) build from source at `codebase.recommended_version` (offline in tools/snapshot only).
- App version from `/abci_info` (`response.version`) or node_info; key caches by it so upgrades invalidate snapshots.

## Local devnet
Use a single-node simd / chain image (e.g. via Docker) for deterministic tests of transport. Document the exact command in the package README when you add it.

## Rules
- Unit tests never hit the network; record fixtures instead (see `testing`). Live checks go in a separate `*.live.test.ts` suite that is opt-in.
- Never log or persist user-pasted bytes or addresses in analytics.
