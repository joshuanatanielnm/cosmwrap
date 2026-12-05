---
name: mcp-server
description: Building the read-only Cosmos MCP server in apps/mcp (stdio + Streamable HTTP) on the official MCP TypeScript SDK. Use when adding or changing MCP tools, schemas, transports, guardrails, or client install docs.
---

# Cosmos MCP server

Read-only. It holds no keys and cannot sign or broadcast; that is the trust promise in the README. Never add a tool that writes to a chain.

## SDK
Use the official MCP TypeScript SDK. It has v1 (`@modelcontextprotocol/sdk`) and a newer v2 line with split packages; check what is installed and read its docs (ts.sdk.modelcontextprotocol.io) before writing code. Register tools with `registerTool(name, { title, description, inputSchema, outputSchema }, handler)` using zod schemas, and return both `content` (text) and `structuredContent`.

## Tools (launch set)
`list_chains`, `chain_info`, `list_query_services`, `describe_type`, `query`, `get_tx`, `search_txs`, `get_balances`, `decode`. Each is a thin wrapper over `@interchain/*` packages; no protobuf or endpoint logic in apps/mcp.

## Tool design rules
- Descriptions are written for an LLM: say what it returns, when to use it vs a sibling tool, and give one example input. Keep names snake_case and stable (they are a public API).
- Inputs: chain accepts chain-registry name or chain ID; method paths accept full gRPC path; bytes accept base64 or hex.
- Outputs: always include `chain`, `height`, `endpoint`. `decode` and `get_tx` include a Decoder share link.
- Guardrails: 10s timeout, response size cap with a pagination hint (`next_key`), `search_txs` limit ≤20, per-chain rate limit on the hosted endpoint.
- Errors are returned as tool results with `isError: true` and an actionable message (e.g. "Unknown method; call list_query_services first"), not thrown.

## Transports
- stdio for `npx @interchain/mcp` (default install). Nothing may write to stdout except the protocol; log to stderr.
- Streamable HTTP for the hosted endpoint (Vercel function or similar), stateless where possible. No auth for launch.

## Verify
- Unit-test handlers with fixtures (see `testing`).
- MCP Inspector against stdio build.
- Install in Claude Code, Claude Desktop and Cursor and run the prompt script, e.g. "What did this Osmosis address do yesterday?", "Decode this tx: …", "What query services does Neutron have for wasm?".
- README has a copy-paste install snippet per client.
