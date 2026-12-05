/** FAQ shown on the home page and published as FAQPage structured data. Plain text only. */
export const FAQ: { q: string; a: string }[] = [
  {
    q: "What can I paste?",
    a: "A transaction hash, raw transaction bytes (TxRaw or Tx), a google.protobuf.Any, a single message or an ABCI query response, as base64 or hex. The format is detected as you paste, and the message type is detected from how cleanly the bytes fit each schema type.",
  },
  {
    q: "Are my bytes sent to a server?",
    a: "No. Decoding runs in your browser against each chain's Protobuf schema. A tx hash is looked up on a public RPC node. Pasted bytes are never stored, and analytics only record coarse labels such as the chain and message type.",
  },
  {
    q: "Which chains are supported?",
    a: "Cosmos Hub, Osmosis, Neutron and a local devnet (simapp). Schemas come from each chain's own descriptors, so module messages such as Osmosis concentrated liquidity or CosmWasm contract calls decode with their real field names.",
  },
  {
    q: "What happens to fields the schema does not know?",
    a: "They are shown with their field number and wire type and flagged as unknown, never dropped. If no type fits, you get the raw wire fields and can pin a type by hand.",
  },
  {
    q: "How do share links work?",
    a: "A tx link holds the chain and hash and decodes again when it is opened. A payload link carries the bytes in the URL. Large payloads go in the #fragment, which never reaches the server. Tx and payload links unfurl with a preview card in Discord, Slack and X.",
  },
  {
    q: "Can my coding agent use it?",
    a: "Yes. The same engine runs as a read-only MCP server that decodes bytes, looks up transactions and queries chain state. Add it to Claude Code, Cursor or Claude Desktop with one command.",
  },
];
