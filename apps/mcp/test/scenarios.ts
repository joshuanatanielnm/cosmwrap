// Tool calls whose HTTP exchanges are recorded into test/fixtures/<scenario>.json
// by scripts/record-fixtures.ts and replayed offline by the tests.

export const OSMO_TX = "8CDDC5017E903EA7C4165AC95037095FD0D0D3ACAE1B20592E0F0E8CCBA43DC9";
export const HUB_TX = "C9BBEE689F98284BC337EB9E373B8F6543740C32F96F356FA403640DB7E0685A";
/** Sender of OSMO_TX and delegator of HUB_TX (public on-chain data). */
export const OSMO_ADDR = "osmo1rr854nge4468u3se56thhc0rnynjgj6603rd65";
export const HUB_ADDR = "cosmos1pm4vd56pkzayvg9qc9ep0wgshvtzqgyyhqhhgj";

export interface ScenarioCall {
  tool: string;
  input: Record<string, unknown>;
}

export const SCENARIOS: Record<string, ScenarioCall[]> = {
  "list-chains": [{ tool: "list_chains", input: { search: "juno" } }],
  "chain-info-osmosis": [{ tool: "chain_info", input: { chain: "osmosis" } }],
  "chain-info-juno": [{ tool: "chain_info", input: { chain: "juno-1" } }],
  "query-osmosis": [
    { tool: "query", input: { chain: "osmosis", method: "/cosmos.bank.v1beta1.Query/SupplyOf", request: { denom: "uosmo" } } },
    { tool: "list_query_services", input: { chain: "osmosis", module: "poolmanager" } },
    { tool: "describe_type", input: { chain: "osmosis", name: "/cosmos.bank.v1beta1.Query/AllBalances" } },
  ],
  "query-hub-validators": [
    { tool: "query", input: { chain: "cosmoshub", method: "/cosmos.staking.v1beta1.Query/Validators", request: { pagination: { limit: "3" } } } },
  ],
  "get-tx-osmosis": [{ tool: "get_tx", input: { chain: "osmosis", hash: OSMO_TX } }],
  "get-tx-any-chain": [{ tool: "get_tx", input: { hash: HUB_TX, include_events: false } }],
  "search-txs-osmosis": [{ tool: "search_txs", input: { chain: "osmosis", address: OSMO_ADDR, limit: 3 } }],
  "balances-osmosis": [{ tool: "get_balances", input: { chain: "osmosis", address: OSMO_ADDR } }],
  "balances-hub": [{ tool: "get_balances", input: { chain: "cosmoshub", address: HUB_ADDR } }],
};
