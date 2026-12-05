// Drive a running server through the official MCP client and call every tool
// against live chains. Prints one line per call.
//
//   pnpm --filter @interchain/mcp smoke                 # spawns `node dist/cli.js` over stdio
//   pnpm --filter @interchain/mcp smoke --http http://127.0.0.1:3333/mcp
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const args = process.argv.slice(2);
const opt = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const httpUrl = opt("--http");
// --server <path/to/cli.js>: e.g. the copy installed from the packed tarball.
const serverPath = opt("--server") ?? "dist/cli.js";
const appDir = fileURLToPath(new URL("..", import.meta.url));
const fixtures = fileURLToPath(new URL("../../../packages/core/test/fixtures/", import.meta.url));

const transport = httpUrl
  ? new StreamableHTTPClientTransport(new URL(httpUrl))
  : new StdioClientTransport({ command: process.execPath, args: [serverPath], cwd: appDir, stderr: "ignore" });
console.log(httpUrl ? `server: ${httpUrl}` : `server: node ${serverPath} (stdio)`);
const client = new Client({ name: "interchain-smoke", version: "0.0.0" });
await client.connect(transport);

const { tools } = await client.listTools();
console.log(`tools (${tools.length}): ${tools.map((t) => t.name).join(", ")}`);

let failures = 0;
async function call(name: string, input: Record<string, unknown>): Promise<Record<string, unknown> | undefined> {
  const started = performance.now();
  const r = await client.callTool({ name, arguments: input });
  const ms = (performance.now() - started).toFixed(0);
  const text = (r.content as { type: string; text?: string }[]).find((c) => c.type === "text")?.text ?? "";
  const first = text.split("\n")[0]?.slice(0, 220);
  if (r.isError) failures++;
  console.log(`${r.isError ? "ERR" : "ok "} ${name} ${JSON.stringify(input).slice(0, 90)} ${ms}ms\n    ${first}`);
  return r.structuredContent as Record<string, unknown> | undefined;
}

const osmoTx = "8CDDC5017E903EA7C4165AC95037095FD0D0D3ACAE1B20592E0F0E8CCBA43DC9";
const hubTx = "C9BBEE689F98284BC337EB9E373B8F6543740C32F96F356FA403640DB7E0685A";
const ntrnTx = "E950A6B5279F6151418C02CC9ACD6CE7D4C95A90E13FD65B4CC38EE347BD0237";

await call("list_chains", { search: "juno" });
for (const chain of ["osmosis", "cosmoshub-4", "neutron"]) await call("chain_info", { chain });
await call("list_query_services", { chain: "neutron", module: "wasm" });
await call("describe_type", { chain: "osmosis", name: "/cosmos.bank.v1beta1.Query/AllBalances" });
await call("query", { chain: "osmosis", method: "/cosmos.bank.v1beta1.Query/SupplyOf", request: { denom: "uosmo" } });
await call("query", { chain: "cosmoshub", method: "/cosmos.staking.v1beta1.Query/Validators", request: { pagination: { limit: "3" } } });
await call("query", { chain: "neutron", method: "/cosmos.bank.v1beta1.Query/Params" });
const osmo = await call("get_tx", { chain: "osmosis", hash: osmoTx });
const hub = await call("get_tx", { hash: hubTx });
await call("get_tx", { chain: "neutron", hash: ntrnTx, include_events: false });
const osmoSender = (osmo?.["messages"] as { from_address?: string }[] | undefined)?.[0]?.from_address;
const hubSender = (hub?.["messages"] as { delegator_address?: string }[] | undefined)?.[0]?.delegator_address;
if (osmoSender) await call("search_txs", { chain: "osmosis", address: osmoSender, limit: 3 });
await call("search_txs", { chain: "neutron", query: "tx.height=61635437", limit: 5 });
if (osmoSender) await call("get_balances", { chain: "osmosis", address: osmoSender });
if (hubSender) await call("get_balances", { chain: "cosmoshub", address: hubSender });
const osmoBytes = readFileSync(`${fixtures}osmosis/send.b64`, "utf8").trim();
await call("decode", { chain: "osmosis", data: osmoBytes });
await call("decode", { chain: "osmosis", data: "0a021803", type: "cosmos.bank.v1beta1.QueryTotalSupplyRequest" });
// Error paths and a registry (non-launch) chain.
await call("query", { chain: "osmosis", method: "/cosmos.bank.v1beta1.Query/Nope" });
await call("chain_info", { chain: "juno" });
const juno = await call("query", { chain: "juno-1", method: "/cosmos.bank.v1beta1.Query/SupplyOf", request: { denom: "ujuno" } });
console.log(`    juno descriptors: ${JSON.stringify(juno?.["schema"])}`);

await client.close();
console.log(failures ? `${failures} call(s) returned isError (some are expected error-path checks)` : "all calls ok");
