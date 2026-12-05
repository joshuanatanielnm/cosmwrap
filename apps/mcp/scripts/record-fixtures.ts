// Record the HTTP exchanges behind each test scenario from the live chains.
//
//   pnpm --filter @interchain/mcp ts scripts/record-fixtures.ts [scenario...]
//
// Writes test/fixtures/<scenario>.json. Registry answers are trimmed to what
// the tools read so fixtures stay small. Review the diff before committing.
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { runTool, type ToolDef } from "../src/guard.js";
import { Services } from "../src/services.js";
import { TOOLS } from "../src/tools/index.js";
import { recordingFetch, type Exchange } from "../test/replay.js";
import { SCENARIOS } from "../test/scenarios.js";
import type { z } from "zod";

const outDir = fileURLToPath(new URL("../test/fixtures/", import.meta.url));
const only = process.argv.slice(2).filter((a) => a !== "--");
const KEEP_LIST = new Set(["cosmoshub", "osmosis", "neutron", "juno", "akash", "stargaze", "terra"]);
const LIST_FIELDS = ["name", "path", "chain_name", "network_type", "pretty_name", "chain_id", "status", "bech32_prefix", "symbol", "denom", "decimals", "versions"];
const ENTRY_FIELDS = ["chain_name", "chain_id", "pretty_name", "bech32_prefix", "codebase", "staking", "apis", "status", "network_type"];

function pick(o: Record<string, unknown>, keys: string[]) {
  return Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
}

function trim(e: Exchange, all: Exchange[]): Exchange {
  if (e.url === "https://chains.cosmos.directory/") {
    const body = JSON.parse(e.body) as { chains: Record<string, unknown>[] };
    const chains = body.chains.filter((c) => KEEP_LIST.has(String(c["name"]))).map((c) => pick(c, LIST_FIELDS));
    return { ...e, body: JSON.stringify({ chains }) };
  }
  if (e.url.startsWith("https://chains.cosmos.directory/") && e.status === 200) {
    const body = JSON.parse(e.body) as { chain: Record<string, unknown> & { assets?: Record<string, unknown>[]; apis?: Record<string, unknown[]> } };
    const others = all.filter((x) => x !== e).map((x) => x.body).join("\n");
    const assets = (body.chain.assets ?? [])
      .filter((a, i) => {
        const denom = String(a["denom"] ?? "");
        return (!denom.startsWith("ibc/") && i < 40) || others.includes(denom);
      })
      .map((a) => pick(a, ["denom", "symbol", "decimals", "name"]));
    const chain: Record<string, unknown> = { ...pick(body.chain, ENTRY_FIELDS), assets };
    if (chain.apis && typeof chain.apis === "object") {
      const apis = chain.apis as Record<string, unknown[]>;
      chain.apis = Object.fromEntries(Object.entries(apis).map(([k, v]) => [k, (v ?? []).slice(0, 5)]));
    }
    return { ...e, body: JSON.stringify({ chain }) };
  }
  return e;
}

await mkdir(outDir, { recursive: true });
for (const [name, calls] of Object.entries(SCENARIOS)) {
  if (only.length && !only.includes(name)) continue;
  const rec = recordingFetch((input, init) => globalThis.fetch(input, init));
  const recordedAt = new Date().toISOString();
  const services = new Services({ fetch: rec.fetch, reflection: false, log: () => {} });
  for (const c of calls) {
    const def = TOOLS.find((t) => t.name === c.tool) as unknown as ToolDef<z.ZodObject, z.ZodObject>;
    const r = await runTool(def, def.inputSchema.parse(c.input), services);
    const first = (r.content[0] as { text?: string }).text?.split("\n")[0];
    console.log(`${name}: ${c.tool} ${r.isError ? "ERROR" : "ok"} - ${first?.slice(0, 160)}`);
  }
  const exchanges = rec.exchanges.map((e) => trim(e, rec.exchanges));
  await writeFile(`${outDir}${name}.json`, `${JSON.stringify({ recordedAt, exchanges }, null, 1)}\n`);
  const bytes = exchanges.reduce((n, e) => n + e.body.length, 0);
  console.log(`  -> ${exchanges.length} exchanges, ${(bytes / 1024).toFixed(1)} KB`);
}
