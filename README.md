# Cosmwrap

Read-only Cosmos developer tooling on one runtime Protobuf engine: the **Decoder** web page and a **Cosmos MCP server** (weeks 2 and 3). Launch chains: Cosmos Hub, Osmosis, Neutron and a local devnet.

> The product name is **Cosmwrap**. It runs at https://cosmwrap.joshuanatanielm.com. The `@interchain/*` npm scope and the license are still placeholders (JOS-5). Renaming the scope is a find-and-replace of `@interchain/` across `package.json` files, imports and the `@interchain/source` export condition.

## Layout

```
apps/web            Next.js 16 Decoder (still the starter page)
apps/mcp            read-only Cosmos MCP server, stdio + Streamable HTTP (see apps/mcp/README.md)
packages/chains     launch chains, chain-registry lookup, endpoint health and failover
packages/transport  CometBFT JSON-RPC: abci_query, tx by hash (REST + block fallback), tx_search, blocks
packages/schemas    descriptor snapshots + live cosmos.reflection.v1, registry building, caching
packages/core       input sniffing, TxRaw/Any/query decoding, type detection, raw wire fallback
tools/              Node-only scripts: snapshot job, fixture recorder, decode CLI, devnet
```

`packages/*` are isomorphic (browser and Node 22+): no `node:*`, no `Buffer`. Inside the repo, packages resolve each other from source through the `@interchain/source` export condition, so tests and scripts need no build step.

## Commands

Requires Node 24 (`.node-version`) and pnpm 12 (`packageManager`).

```bash
pnpm install
pnpm test          # all unit + golden tests, offline
pnpm typecheck && pnpm lint && pnpm build
pnpm decode <txhash> [--chain osmosis] [--tree|--json] [--offline]
pnpm gate          # decode every recorded fixture tx by hash from the live chains
pnpm gate --offline
pnpm snapshot [cosmoshub osmosis neutron devnet]   # refresh descriptor snapshots
pnpm record-fixtures <chain> --auto --target 20    # record real txs as golden fixtures
UPDATE_GOLDEN=1 pnpm --filter @interchain/core test   # rewrite goldens, then review the diff
pnpm test:live     # opt-in tests against real chains
pnpm --filter @interchain/mcp dev     # MCP server over stdio, from source
pnpm --filter @interchain/mcp build && node apps/mcp/dist/cli.js --http --port 3333   # Streamable HTTP
```

Local devnet: see [tools/devnet/README.md](tools/devnet/README.md).

## How decoding works

1. `transport` fetches bytes (e.g. `tx?hash=0x…`), reporting chain, endpoint and height.
2. `schemas` loads the chain's `FileDescriptorSet`: committed snapshot first (`packages/schemas/snapshots`, keyed by app version), then live `cosmos.reflection.v1` over `abci_query`.
3. `core` decodes with `@bufbuild/protobuf` v2 against runtime descriptors (no codegen): TxRaw body and auth info, every nested `Any`, CosmWasm JSON payloads, query responses by method path. Unlabelled bytes go through type detection; low confidence falls back to the raw wire tree.

Reflection over `abci_query` answers on Cosmos Hub (v29.2.0), Osmosis (32.0.2) and the simapp devnet, but **not on Neutron (11.4.0)**, whose snapshot comes from gRPC server reflection in `tools/snapshot`. Live Neutron discovery from a browser will need the small server proxy from the plan.
