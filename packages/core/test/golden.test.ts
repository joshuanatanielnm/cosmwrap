// Golden-file decode tests over real recorded txs and query responses.
// Update deliberately with: UPDATE_GOLDEN=1 pnpm --filter @interchain/core test
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decodeQueryResponse, decodeTx, detectType, fromBase64, TX_RAW } from "../src/index.js";
import { FIXTURE_DIR, fixtureChains, fixtureIndex, registryFor } from "./helpers.js";

const UPDATE = process.env["UPDATE_GOLDEN"] === "1";

function golden(path: string, actual: unknown) {
  const text = JSON.stringify(actual, null, 2) + "\n";
  if (UPDATE || !existsSync(path)) {
    writeFileSync(path, text);
    return;
  }
  expect(JSON.parse(text)).toEqual(JSON.parse(readFileSync(path, "utf8")));
}

for (const chain of fixtureChains()) {
  describe(`${chain} txs`, () => {
    const entries = fixtureIndex(chain);
    it("has at least 20 recorded txs", () => {
      expect(entries.length).toBeGreaterThanOrEqual(20);
    });
    for (const e of entries) {
      it(`${e.name} decodes with zero unknown fields`, async () => {
        const bytes = fromBase64(readFileSync(join(FIXTURE_DIR, chain, `${e.name}.b64`), "utf8").trim());
        const registry = registryFor(chain);
        const r = await decodeTx(bytes, registry);
        if (!r.ok) throw new Error(r.error);
        expect(r.value.hash).toBe(e.hash);
        expect(r.value.issues).toEqual([]);
        expect(r.value.unknownFieldCount).toBe(0);
        expect(r.value.messageTypes).toEqual(e.messageTypes);
        // Unlabelled bytes are detected as a tx.
        const d = detectType(bytes, registry);
        expect(d.winner?.typeName).toBe(TX_RAW);
        expect(d.label).toBe("high");
        golden(join(FIXTURE_DIR, chain, `${e.name}.golden.json`), {
          hash: r.value.hash,
          messageTypes: r.value.messageTypes,
          tx: r.value.json,
        });
      });
    }
  });

  const qdir = join(FIXTURE_DIR, chain, "queries");
  if (!existsSync(qdir)) continue;
  describe(`${chain} query responses`, () => {
    for (const file of readdirSync(qdir).filter((f) => f.endsWith(".json") && !f.endsWith(".golden.json"))) {
      it(file.replace(/\.json$/, ""), () => {
        const q = JSON.parse(readFileSync(join(qdir, file), "utf8")) as { path: string; responseBase64: string };
        const r = decodeQueryResponse(registryFor(chain), q.path, fromBase64(q.responseBase64));
        if (!r.ok) throw new Error(r.error);
        expect(r.value.issues).toEqual([]);
        expect(r.value.unknownFieldCount).toBe(0);
        golden(join(qdir, file.replace(/\.json$/, ".golden.json")), { path: q.path, typeName: r.value.typeName, json: r.value.json });
      });
    }
  });
}
