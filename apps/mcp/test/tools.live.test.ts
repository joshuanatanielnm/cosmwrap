// Opt-in: hits real chains. `pnpm --filter @interchain/mcp test:live`
import { describe, expect, it } from "vitest";
import { Services } from "../src/services.js";
import { call, expectMeta } from "./helpers.js";
import { HUB_ADDR, HUB_TX, OSMO_ADDR, OSMO_TX } from "./scenarios.js";

const services = new Services({ log: () => {} });

describe("live chains", () => {
  it("get_tx on Osmosis and (chain auto-detected) the Hub", async () => {
    const osmo = await call(services, "get_tx", { chain: "osmosis", hash: OSMO_TX });
    expect(osmo.result.isError, osmo.text).toBeFalsy();
    expect(osmo.data).toMatchObject({ hash: OSMO_TX, success: true, unknown_field_count: 0 });
    expectMeta(osmo.data);
    const hub = await call(services, "get_tx", { hash: HUB_TX });
    expect(hub.data["chain"]).toBe("cosmoshub");
  });

  it("query on Osmosis, the Hub and Neutron", async () => {
    for (const chain of ["osmosis", "cosmoshub", "neutron"]) {
      const r = await call(services, "query", { chain, method: "/cosmos.bank.v1beta1.Query/Params" });
      expect(r.result.isError, r.text).toBeFalsy();
      expectMeta(r.data);
      expect(Number(r.data["height"])).toBeGreaterThan(0);
    }
  });

  it("get_balances on Osmosis and the Hub", async () => {
    for (const [chain, address] of [["osmosis", OSMO_ADDR], ["cosmoshub", HUB_ADDR]] as const) {
      const r = await call(services, "get_balances", { chain, address });
      expect(r.result.isError, r.text).toBeFalsy();
      expectMeta(r.data);
      expect(Array.isArray(r.data["balances"])).toBe(true);
    }
  });
});
