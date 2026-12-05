// Runs the decode CLI path for every recorded fixture hash against the live chains.
//   node --conditions=@interchain/source --import tsx cli/gate.ts [--offline]
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getChain } from "@interchain/chains";
import { ChainClient } from "@interchain/transport";
import { decodeTx, fromBase64 } from "@interchain/core";
import { FIXTURE_DIR, loadSchema } from "../lib/node-schemas.js";

const offline = process.argv.includes("--offline");
let pass = 0;
const failures: string[] = [];
for (const name of ["cosmoshub", "osmosis", "neutron", "devnet"]) {
  const chain = getChain(name)!;
  const index = JSON.parse(await readFile(join(FIXTURE_DIR, name, "index.json"), "utf8")) as { name: string; hash: string }[];
  const schema = await loadSchema(name);
  const client = new ChainClient(chain);
  let ok = 0;
  for (const e of index) {
    const bytes = offline
      ? fromBase64((await readFile(join(FIXTURE_DIR, name, `${e.name}.b64`), "utf8")).trim())
      : await client.getTx(e.hash).then((r) => (r.ok ? r.value.txBytes : (failures.push(`${name} ${e.hash}: ${r.error.message}`), undefined)));
    if (!bytes) continue;
    const r = await decodeTx(bytes, schema.registry);
    if (r.ok && r.value.hash === e.hash && r.value.unknownFieldCount === 0) ok++;
    else failures.push(`${name} ${e.hash}: ${r.ok ? `${r.value.unknownFieldCount} unknown fields` : r.error}`);
  }
  console.log(`${name}: ${ok}/${index.length} decoded by hash${offline ? " (offline)" : ""}`);
  pass += ok;
}
for (const f of failures) console.log(`  FAIL ${f}`);
console.log(`total ${pass} decoded, ${failures.length} failures`);
process.exit(failures.length ? 1 : 0);
