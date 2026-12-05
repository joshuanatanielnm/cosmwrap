// Record abci_query responses for golden query-decoding tests.
//   node --conditions=@interchain/source --import tsx fixtures/record-queries.ts [chain...]
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fromJson, toBinary, type JsonValue } from "@bufbuild/protobuf";
import { getChain } from "@interchain/chains";
import { ChainClient, toBase64, toHex } from "@interchain/transport";
import { resolveMethod } from "@interchain/core";
import { FIXTURE_DIR, loadSchema } from "../lib/node-schemas.js";

const page = (limit: number, reverse = false) => ({ pagination: { limit: String(limit), reverse } });

export const QUERIES: Record<string, { name: string; path: string; request: JsonValue }[]> = {
  cosmoshub: [
    { name: "bank-total-supply", path: "/cosmos.bank.v1beta1.Query/TotalSupply", request: page(3) },
    { name: "staking-validators", path: "/cosmos.staking.v1beta1.Query/Validators", request: { status: "BOND_STATUS_BONDED", ...page(2) } },
    { name: "gov-proposals", path: "/cosmos.gov.v1.Query/Proposals", request: page(2, true) },
  ],
  osmosis: [
    { name: "poolmanager-pool-1", path: "/osmosis.poolmanager.v1beta1.Query/Pool", request: { pool_id: "1" } },
    { name: "poolmanager-num-pools", path: "/osmosis.poolmanager.v1beta1.Query/NumPools", request: {} },
    { name: "bank-total-supply", path: "/cosmos.bank.v1beta1.Query/TotalSupply", request: page(3) },
  ],
  neutron: [
    { name: "dex-params", path: "/neutron.dex.Query/Params", request: {} },
    { name: "cron-schedules", path: "/neutron.cron.Query/Schedules", request: page(2) },
    { name: "bank-total-supply", path: "/cosmos.bank.v1beta1.Query/TotalSupply", request: page(3) },
  ],
  devnet: [
    { name: "bank-total-supply", path: "/cosmos.bank.v1beta1.Query/TotalSupply", request: page(3) },
    { name: "staking-validators", path: "/cosmos.staking.v1beta1.Query/Validators", request: page(2) },
    { name: "gov-proposals", path: "/cosmos.gov.v1.Query/Proposals", request: page(2) },
  ],
};

const names = process.argv.slice(2).filter((a) => a !== "--");
for (const name of names.length ? names : ["cosmoshub", "osmosis", "neutron"]) {
  const chain = getChain(name);
  if (!chain) throw new Error(`unknown chain ${name}`);
  const schema = await loadSchema(chain.name);
  const client = new ChainClient(chain);
  const dir = join(FIXTURE_DIR, chain.name, "queries");
  await mkdir(dir, { recursive: true });
  for (const q of QUERIES[chain.name] ?? []) {
    const method = resolveMethod(schema.registry, q.path);
    if (!method) {
      console.log(`${name} ${q.path}: not in registry`);
      continue;
    }
    const req = toBinary(method.input, fromJson(method.input, q.request, { registry: schema.registry }));
    const r = await client.abciQuery(q.path, req);
    if (!r.ok) {
      console.log(`${name} ${q.path}: ${r.error.message}`);
      continue;
    }
    await writeFile(
      join(dir, `${q.name}.json`),
      JSON.stringify(
        { chain: name, path: q.path, requestHex: toHex(req), responseBase64: toBase64(r.value.value), height: r.value.height, appVersion: schema.appVersion },
        null,
        2,
      ) + "\n",
    );
    console.log(`${name} ${q.name}: ${r.value.value.length} bytes at ${r.value.height}`);
  }
}
