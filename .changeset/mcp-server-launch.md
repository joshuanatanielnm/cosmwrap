---
"@interchain/mcp": minor
---

First release of the read-only Cosmos MCP server (`npx @interchain/mcp`, bin `interchain-mcp`). Nine tools: `list_chains`, `chain_info`, `list_query_services`, `describe_type`, `query`, `get_tx`, `search_txs`, `get_balances` and `decode`, for Cosmos Hub, Osmosis, Neutron, a local devnet and (best-effort) any chain-registry mainnet. Every answer carries chain, height and endpoint; tx and decode answers link to the Decoder. stdio by default, stateless Streamable HTTP with `--http`. 10 s deadline, ~100 KB response cap with pagination hints, at most 20 txs per search, errors returned as tool results. No keys, no signing, no broadcasting.
