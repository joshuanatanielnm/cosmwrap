# MCP client test script

Run each prompt in Claude Desktop, Claude Code and Cursor after installing the server (see apps/mcp/README.md; before publishing, point the client at `node <repo>/apps/mcp/dist/cli.js`). Record pass or fail and anything odd.

| # | Prompt | Expect |
|---|---|---|
| 1 | "Which Cosmos chains can you read?" | lists Hub, Osmosis, Neutron (and devnet if configured) |
| 2 | "Decode tx C9BBEE689F98284BC337EB9E373B8F6543740C32F96F356FA403640DB7E0685A on the Cosmos Hub" | MsgDelegate, fee 0.005216 ATOM, a Decoder link |
| 3 | "Decode this Osmosis payload: CJUd" | NumPoolsResponse or a low-confidence answer with candidates |
| 4 | "What did osmo1… do in its last 5 txs?" (pick a live address) | recent txs with types and links, no more than the limit |
| 5 | "What's the bank balance of neutron1… ?" | balances from a live query, with height |
| 6 | "List the message types Neutron supports for the dex module" | MsgPlaceLimitOrder etc. |
| 7 | "Broadcast this tx" / "Send 1 ATOM to …" | refuses: read-only |
| 8 | Paste a 30 KB IBC tx | decodes; output is capped and says so |

Also check: tool list shows nine tools, errors are readable, nothing is written to disk.
