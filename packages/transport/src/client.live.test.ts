// Opt-in: pnpm test:live
import { describe, expect, it } from "vitest";
import { LAUNCH_CHAINS } from "@interchain/chains";
import { ChainClient } from "./client.js";

for (const chain of Object.values(LAUNCH_CHAINS)) {
  describe(`live ${chain.name}`, () => {
    const c = new ChainClient(chain);
    it("answers abci_info and a bank params abci_query", async () => {
      const info = await c.abciInfo();
      expect(info.ok).toBe(true);
      const q = await c.abciQuery("/cosmos.bank.v1beta1.Query/Params");
      expect(q.ok).toBe(true);
    });
  });
}
