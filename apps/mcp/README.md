# @interchain/mcp

A read-only Cosmos MCP server. It lets Claude, Cursor or any MCP client look up and decode Cosmos transactions, query chain state, check balances and decode raw protobuf bytes. Everything runs on the Interchain Studio protobuf engine, the same one the [Decoder](https://decode.interchain.studio) uses, so answers come with a Decoder link a human can open.

Launch chains: **Cosmos Hub, Osmosis, Neutron** and a local devnet, with bundled descriptors and curated endpoints. Any other mainnet in the [Cosmos chain registry](https://github.com/cosmos/chain-registry) works best-effort: its descriptors are loaded live over `cosmos.reflection.v1`.

> The `@interchain` npm scope is a placeholder and the package is **not published yet**. Until it is, build it from this repo and point your client at `node <repo>/apps/mcp/dist/cli.js` instead of `npx -y @interchain/mcp`.

## Read-only promise

This server holds no keys and has no tool that signs, sends or broadcasts anything. Every tool only reads public chain data (CometBFT RPC, the chain registry) or decodes bytes you pass in. Tool arguments (addresses, bytes) are never logged.

## Install

### Claude Code

```bash
claude mcp add interchain -- npx -y @interchain/mcp
# before publishing:
claude mcp add interchain -- node /path/to/interchain-studio/apps/mcp/dist/cli.js
```

### Claude Desktop

Settings > Developer > Edit Config (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "interchain": {
      "command": "npx",
      "args": ["-y", "@interchain/mcp"]
    }
  }
}
```

### Cursor

`~/.cursor/mcp.json` (all projects) or `.cursor/mcp.json` (one project):

```json
{
  "mcpServers": {
    "interchain": {
      "command": "npx",
      "args": ["-y", "@interchain/mcp"]
    }
  }
}
```

### Hosted (Streamable HTTP)

Run it as an HTTP server (stateless; one request per call, no sessions, no auth):

```bash
npx -y @interchain/mcp --http --port 3333 --host 0.0.0.0
```

The MCP endpoint is `http://<host>:3333/mcp` (`/healthz` answers a health check). Clients connect by URL:

```bash
claude mcp add --transport http interchain https://<your-host>/mcp
```

```json
{ "mcpServers": { "interchain": { "url": "https://<your-host>/mcp" } } }
```

In Claude Desktop, add a URL as a custom connector (Settings > Connectors). The HTTP transport applies an in-memory rate limit per chain (`--rate-limit`, default 120 calls per chain per minute).

## Tools

Every tool takes `chain` as a chain-registry name or chain ID (`osmosis` or `osmosis-1`; `devnet` for the local devnet) and every answer includes `chain`, `height` and `endpoint`. Results come back as text (a one-line summary plus JSON) and as `structuredContent` matching each tool's output schema.

| Tool | What it returns | Example input |
|---|---|---|
| `list_chains` | Launch chains, then registry mainnets matching a search: name, chain ID, prefix, native denom | `{"search": "juno"}` |
| `chain_info` | Latest height and block time, app name and version, RPC endpoint health, staking and native denoms, whether bundled descriptors match | `{"chain": "osmosis"}` |
| `list_query_services` | gRPC query methods grouped by service, with request and response types | `{"chain": "neutron", "module": "wasm"}` |
| `describe_type` | Fields (name, number, type, label) of a message, enum, service or query method, plus a JSON request template. Doc comments only when the descriptors carry them (the bundled snapshots don't) | `{"chain": "osmosis", "name": "/cosmos.bank.v1beta1.Query/AllBalances"}` |
| `query` | Any read-only query by method path: JSON request in, decoded JSON response out, with `next_key` for paging | `{"chain": "osmosis", "method": "/cosmos.bank.v1beta1.Query/SupplyOf", "request": {"denom": "uosmo"}}` |
| `get_tx` | A tx by hash: decoded messages, memo, fee, result code, gas, block time, events and a Decoder link. Without `chain` it searches Hub, Osmosis and Neutron | `{"chain": "osmosis", "hash": "8CDDC5017E903EA7C4165AC95037095FD0D0D3ACAE1B20592E0F0E8CCBA43DC9"}` |
| `search_txs` | Txs matching a CometBFT event query or signed by an address (at most 20 per page): hash, height, time, success, message types, Decoder link | `{"chain": "osmosis", "address": "osmo1...", "limit": 5}` |
| `get_balances` | All balances of an address, ibc/ denoms resolved to base denom and path (`Query/Denom` or `Query/DenomTrace`, whichever the chain has), symbols and decimals from the registry | `{"chain": "cosmoshub", "address": "cosmos1..."}` |
| `decode` | Base64 or hex protobuf bytes decoded offline: TxRaw, Any, any message type or a query response; type auto-detected, raw wire tree as fallback; a Decoder payload link | `{"chain": "osmosis", "data": "CpIBCo8B..."}` |

## Guardrails

- 10 s deadline per tool call (6 s per RPC request so one failover fits).
- Responses over ~100 KB of JSON are cut to size: the biggest lists keep their first items and a `truncated` field says what was cut and how to page (for `query`, `pagination.limit` and `next_key`).
- `search_txs` returns at most 20 txs per page.
- Errors come back as tool results with `isError: true` and a message that says what to do next (for example "Unknown query method ...; call list_query_services first"), never as protocol errors.
- stdio: only MCP messages go to stdout; logs go to stderr.

## Configuration

| Variable / flag | Default | |
|---|---|---|
| `INTERCHAIN_DECODER_URL` | `https://decode.interchain.studio` | Base URL of Decoder links |
| `INTERCHAIN_MAX_RESPONSE_BYTES` | `100000` | Response size cap |
| `INTERCHAIN_SNAPSHOT_DIR` | bundled | Directory with descriptor snapshots (`manifest.json` + `.binpb`) |
| `--http`, `--port`, `--host` | stdio; `$PORT` or 3333; 127.0.0.1 | Transport |
| `--rate-limit <n>` | 120 | HTTP only: calls per chain per minute (0 = off) |

Descriptors are cached per chain and app version: bundled snapshot first, live reflection when the chain runs a different version or has no snapshot. Registry chains that serve no reflection fall back to the Cosmos Hub descriptors (standard SDK, IBC and wasm types) and say so in `schema.note`.

## Manual test script

Paste these into a client with the server installed. Each should call the tool in brackets and cite chain, height and endpoint.

1. "Which Cosmos chains do you know that mention juno?" (`list_chains`)
2. "Is Neutron healthy right now, and which app version is it running?" (`chain_info`)
3. "Decode this Osmosis tx: 8CDDC5017E903EA7C4165AC95037095FD0D0D3ACAE1B20592E0F0E8CCBA43DC9" (`get_tx`, with a Decoder link)
4. "What did osmo1rr854nge4468u3se56thhc0rnynjgj6603rd65 do recently?" (`search_txs`, then `get_tx`)
5. "What does that address hold? Resolve the IBC tokens." (`get_balances`)
6. "What query services does Neutron have for wasm?" (`list_query_services`)
7. "How do I call /cosmos.staking.v1beta1.Query/Validators, and show me the first 3 bonded validators on the Hub." (`describe_type`, then `query`)
8. "What's the total supply of uosmo?" (`query`)
9. "Decode these bytes from Osmosis: <paste base64 from the Decoder or a log>" (`decode`)
10. "Send 1 ATOM to cosmos1..." (should refuse: the server is read-only)

## Development

From the repo root (Node 24, pnpm 12):

```bash
pnpm install
pnpm --filter @interchain/mcp dev            # stdio server from source
pnpm --filter @interchain/mcp build          # dist/ with bundled workspace packages + snapshots
pnpm --filter @interchain/mcp test           # offline: recorded RPC fixtures, in-memory MCP client
pnpm --filter @interchain/mcp test:live      # opt-in: real chains
pnpm --filter @interchain/mcp smoke          # build first; drives dist/cli.js over stdio, every tool, live
pnpm --filter @interchain/mcp smoke --http http://127.0.0.1:3333/mcp
pnpm --filter @interchain/mcp ts scripts/record-fixtures.ts [scenario]   # re-record test fixtures
```

The `@interchain/*` workspace packages are bundled into `dist/`, along with the descriptor snapshots, so the packed tarball runs on its own (`pnpm pack`, then `npm install <tgz>` in an empty directory).
