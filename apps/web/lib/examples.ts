/** One-click examples for the empty state. Hashes are real mainnet txs from the golden fixtures. */
export interface Example {
  id: string;
  chain: string;
  label: string;
  /** Shown after the chain name, e.g. "tx hash". */
  detail: string;
  text: string;
  queryPath?: string;
}

export const EXAMPLES: Example[] = [
  {
    id: "hub-delegate-hash",
    chain: "cosmoshub",
    label: "Delegate",
    detail: "tx hash",
    text: "C9BBEE689F98284BC337EB9E373B8F6543740C32F96F356FA403640DB7E0685A",
  },
  {
    id: "osmo-position-hash",
    chain: "osmosis",
    label: "Create CL position",
    detail: "tx hash",
    text: "3098C61A93B623B337969025C9A2538C004641668AF4BFD6EE59690374DD39F7",
  },
  {
    id: "ntrn-wasm-hash",
    chain: "neutron",
    label: "CosmWasm swap",
    detail: "tx hash",
    text: "BD049EFC7509B0B6F0A2698EF8658212D3AB9F18D4027B4D7228CB40DD192C7A",
  },
  {
    id: "osmo-pool-query",
    chain: "osmosis",
    label: "Pool query response",
    detail: "query response",
    queryPath: "/osmosis.poolmanager.v1beta1.Query/Pool",
    text: "CtACChovb3Ntb3Npcy5nYW1tLnYxYmV0YTEuUG9vbBKxAgo/b3NtbzFtdzBhYzZyd2xwNXI4d2Fwd2szenM2ZzI5aDhmY3NjeHFha2R6dzllbWtuZTZjOHdqcDlxMHQzdjh0EAEaFQoQMjAwMDAwMDAwMDAwMDAwMBIBMCIDMjRoKikKC2dhbW0vcG9vbC8xEhozNDk3Njg4MTc5NjU1MDgzOTEzMTgxMTU4NjJnClQKRGliYy8yNzM5NEZCMDkyRDJFQ0NENTYxMjNDNzRGMzZFNEMxRjkyNjAwMUNFQURBOUNBOTdFQTYyMkIyNUY0MUU1RUIyEgwyMzY2NTkwNjYzNzUSDzUzNjg3MDkxMjAwMDAwMDIqChcKBXVvc21vEg4xMDI1NTI2NjA3MTkxNhIPNTM2ODcwOTEyMDAwMDAwOhAxMDczNzQxODI0MDAwMDAw",
  },
];
