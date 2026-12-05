# Decoder launch posts (draft)

## X thread

1/ I built a Cosmos decoder that reads any bytes you throw at it: tx hashes, raw tx bytes, an Any, an ABCI query response. Paste, read, share a link. Cosmos Hub, Osmosis and Neutron today.
cosmwrap.joshuanatanielm.com
[30s recording]

2/ It decodes against each chain's own Protobuf schema, pulled from the chain via reflection. No codegen, so chain-specific types (Osmosis CL positions, Neutron dex, CosmWasm messages) come out readable, Any inside Any.

3/ Unknown fields are shown with their field number, never dropped. If the bytes don't match anything with confidence, you get the raw wire tree and a list of likely types to pick from.

4/ Every decode has a share link that re-decodes when it's opened, with a preview card in Discord, Slack and X. Big payloads stay in the URL fragment, so they never reach the server.

5/ It all runs in your browser. No wallet, no account, nothing pasted is stored or sent to analytics.
Next week: the same engine as an MCP server, so your coding agent can read chain data too.

## Cosmos forum (tooling)

**Title:** Decoder for Cosmos tx bytes, Anys and query responses (Hub, Osmosis, Neutron)

I kept hitting the same wall: a base64 blob in a log, a hex response from abci_query, or a tx hash someone pasted in Discord, and no quick way to read it without codegen for that chain.

The Decoder at cosmwrap.joshuanatanielm.com takes any of those and shows a tree and JSON:

- tx hash: fetched from public RPC, with fee, status and gas
- raw tx bytes, `google.protobuf.Any`, query responses (auto-detected, or pin a query path)
- CosmWasm message bytes shown as JSON
- unknown fields shown, never dropped
- share links that re-decode on open

It uses the chain's own descriptors (cosmos.reflection.v1 or gRPC reflection), snapshotted per app version. Decoding runs in the browser.

Feedback I'd love: bytes it fails on, chains you want next, and whether a link format for explorers or docs would help.

## Channel post (Osmosis / Neutron / Hub dev channels, where allowed)

Made a small decoder for Cosmos bytes: paste a tx hash, raw tx, Any or query response and get readable JSON, with a link you can drop in a thread. Works with {chain}'s own types (e.g. {example}). cosmwrap.joshuanatanielm.com/{chain}/tx/{HASH}
