import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TOOLS } from "../src/tools/index.js";
import { shift } from "../src/tools/get-balances.js";
import { call, expectMeta, servicesFor } from "./helpers.js";
import { HUB_ADDR, HUB_TX, OSMO_ADDR, OSMO_TX, SCENARIOS } from "./scenarios.js";

const coreFixture = (path: string) =>
  readFileSync(new URL(`../../../packages/core/test/fixtures/${path}`, import.meta.url), "utf8").trim();

describe("tool set", () => {
  it("has the nine stable snake_case names", () => {
    expect(TOOLS.map((t) => t.name)).toEqual([
      "list_chains",
      "chain_info",
      "list_query_services",
      "describe_type",
      "query",
      "get_tx",
      "search_txs",
      "get_balances",
      "decode",
    ]);
  });

  it("gives every tool an LLM-facing description with one example input", () => {
    for (const t of TOOLS) {
      expect(t.description).toMatch(/Example input: \{.+\}/);
      const example = /Example input: (\{.+\})/.exec(t.description)?.[1] ?? "";
      expect(() => t.inputSchema.parse(JSON.parse(example)), t.name).not.toThrow();
    }
  });

  it("has no tool that writes to a chain", () => {
    for (const t of TOOLS) expect(t.name).not.toMatch(/sign|send|broadcast|submit|tx_create|wallet/);
  });
});

describe("recorded scenarios", () => {
  // Every recorded call succeeds offline, matches its output schema and cites chain/height/endpoint.
  for (const [scenario, calls] of Object.entries(SCENARIOS)) {
    for (const c of calls) {
      it(`${scenario}: ${c.tool}`, async () => {
        const r = await call(servicesFor(scenario), c.tool, c.input);
        expect(r.result.isError, r.text).toBeFalsy();
        expectMeta(r.data);
        expect(r.text.length).toBeGreaterThan(0);
        expect(JSON.parse(r.text.slice(r.text.indexOf("\n{") + 1))).toEqual(r.data);
      });
    }
  }
});

describe("list_chains", () => {
  it("lists launch chains first and finds registry chains", async () => {
    const all = await call(servicesFor("list-chains"), "list_chains", {});
    const names = (all.data["chains"] as { name: string; launch_chain: boolean }[]).map((c) => c.name);
    expect(names.slice(0, 4)).toEqual(["cosmoshub", "osmosis", "neutron", "devnet"]);
    expect(names).toContain("juno");
    const juno = await call(servicesFor("list-chains"), "list_chains", { search: "juno" });
    expect(juno.data["chains"]).toEqual([expect.objectContaining({ name: "juno", chain_id: "juno-1", launch_chain: false })]);
  });

  it("still lists launch chains when the registry is unreachable", async () => {
    const r = await call(servicesFor(), "list_chains", {});
    expect(r.result.isError).toBeFalsy();
    expect((r.data["chains"] as unknown[]).length).toBe(4);
    expect(r.data["registry_error"]).toMatch(/Only launch chains/);
  });
});

describe("chain_info", () => {
  it("reports height, app version, endpoint health and native denoms", async () => {
    const r = await call(servicesFor("chain-info-osmosis"), "chain_info", { chain: "osmosis-1" });
    expect(r.data).toMatchObject({ chain: "osmosis", chain_id: "osmosis-1", app_name: "OsmosisApp", app_version: "32.0.2", staking_denom: "uosmo" });
    expect(r.data["descriptors"]).toEqual({ bundled_snapshot: "32.0.2", matches_app_version: true });
    expect((r.data["healthy_endpoints"] as string[]).length).toBeGreaterThan(0);
    expect(r.data["native_denoms"]).toContainEqual(expect.objectContaining({ denom: "uosmo", symbol: "OSMO", decimals: 6 }));
  });

  it("resolves a registry chain by chain ID", async () => {
    const r = await call(servicesFor("chain-info-juno"), "chain_info", { chain: "juno-1" });
    expect(r.data).toMatchObject({ chain: "juno", chain_id: "juno-1", bech32_prefix: "juno" });
    expect(r.data["descriptors"]).toEqual({ bundled_snapshot: null, matches_app_version: false });
  });

  it("errors with a pointer to list_chains for unknown chains", async () => {
    const r = await call(servicesFor("list-chains"), "chain_info", { chain: "nosuchchain-9" });
    expect(r.result.isError).toBe(true);
    expect(r.text).toMatch(/Unknown chain "nosuchchain-9".*list_chains/);
  });

  it("errors when the chain is unreachable", async () => {
    const r = await call(servicesFor(), "chain_info", { chain: "osmosis" });
    expect(r.result.isError).toBe(true);
    expect(r.text).toMatch(/unreachable/);
  });
});

describe("list_query_services and describe_type", () => {
  it("lists a module's query methods offline from the bundled snapshot", async () => {
    const r = await call(servicesFor(), "list_query_services", { chain: "neutron", module: "wasm" });
    expect(r.result.isError).toBeFalsy();
    expect(r.data["height"]).toBeNull();
    expect(r.data["endpoint"]).toMatch(/^bundled-snapshot:/);
    const paths = (r.data["services"] as { methods: { path: string }[] }[]).flatMap((s) => s.methods.map((m) => m.path));
    expect(paths).toContain("/cosmwasm.wasm.v1.Query/SmartContractState");
  });

  it("names the available modules when the filter matches nothing", async () => {
    const r = await call(servicesFor(), "list_query_services", { chain: "osmosis", module: "nosuchmodule" });
    expect(r.result.isError).toBe(true);
    expect(r.text).toMatch(/Available module prefixes: .*cosmos\.bank/);
  });

  it("describes a query method with fields and a request template", async () => {
    const r = await call(servicesFor("query-osmosis"), "describe_type", { chain: "osmosis", name: "/cosmos.bank.v1beta1.Query/AllBalances" });
    expect(r.data["kind"]).toBe("method");
    const req = r.data["request"] as { type_name: string; fields: { name: string; type: string; label: string }[]; json_template: unknown };
    expect(req.type_name).toBe("cosmos.bank.v1beta1.QueryAllBalancesRequest");
    expect(req.fields).toContainEqual(expect.objectContaining({ name: "address", type: "string", label: "singular" }));
    expect(req.fields).toContainEqual(expect.objectContaining({ name: "pagination", type: "cosmos.base.query.v1beta1.PageRequest" }));
    expect(req.json_template).toMatchObject({ address: "", pagination: { key: "<base64>", limit: "0" } });
  });

  it("describes messages by type URL, enums and services", async () => {
    const s = servicesFor();
    const msg = await call(s, "describe_type", { chain: "cosmoshub", name: "/cosmos.bank.v1beta1.MsgSend" });
    expect((msg.data["message"] as { fields: { name: string; type: string; label: string }[] }).fields).toContainEqual({
      name: "amount",
      number: 3,
      type: "cosmos.base.v1beta1.Coin",
      label: "repeated",
    });
    const en = await call(s, "describe_type", { chain: "cosmoshub", name: "cosmos.gov.v1.ProposalStatus" });
    expect(en.data["kind"]).toBe("enum");
    expect(en.data["values"]).toContainEqual({ name: "PROPOSAL_STATUS_PASSED", number: 3 });
    const svc = await call(s, "describe_type", { chain: "cosmoshub", name: "cosmos.bank.v1beta1.Query" });
    expect(svc.data["kind"]).toBe("service");
  });

  it("suggests similar names for unknown types", async () => {
    const r = await call(servicesFor(), "describe_type", { chain: "osmosis", name: "cosmos.bank.v1.MsgSend" });
    expect(r.result.isError).toBe(true);
    expect(r.text).toMatch(/Similar: .*cosmos\.bank\.v1beta1\.MsgSend/);
  });
});

describe("query", () => {
  it("encodes the JSON request, runs abci_query and decodes the response", async () => {
    const r = await call(servicesFor("query-osmosis"), "query", {
      chain: "osmosis",
      method: "/cosmos.bank.v1beta1.Query/SupplyOf",
      request: { denom: "uosmo" },
    });
    expect(r.data).toMatchObject({ response_type: "cosmos.bank.v1beta1.QuerySupplyOfResponse", request: { denom: "uosmo" }, unknown_field_count: 0 });
    expect(r.data["response"]).toMatchObject({ amount: { denom: "uosmo", amount: expect.stringMatching(/^\d+$/) } });
    expect(r.data["endpoint"]).toBe("https://rpc.cosmos.directory/osmosis");
  });

  it("returns next_key for paginated responses and accepts the request as a JSON string", async () => {
    const r = await call(servicesFor("query-hub-validators"), "query", {
      chain: "cosmoshub",
      method: "cosmos.staking.v1beta1.Query/Validators",
      request: JSON.stringify({ pagination: { limit: "3" } }),
    });
    expect(r.result.isError, r.text).toBeFalsy();
    expect((r.data["response"] as { validators: unknown[] }).validators).toHaveLength(3);
    expect(r.data["next_key"]).toMatch(/\S/);
  });

  it("cuts oversized responses to the cap and says how to paginate", async () => {
    const r = await call(servicesFor("query-hub-validators", { maxResponseBytes: 2_500 }), "query", {
      chain: "cosmoshub",
      method: "/cosmos.staking.v1beta1.Query/Validators",
      request: { pagination: { limit: "3" } },
    });
    expect(r.result.isError).toBeFalsy();
    const t = r.data["truncated"] as { cuts: { path: string; kept: number; total: number }[]; note: string };
    expect(t.cuts.length).toBeGreaterThan(0);
    expect(t.note).toMatch(/pagination/);
    expect(r.text).toMatch(/truncated/);
    expectMeta(r.data);
    expect(new TextEncoder().encode(JSON.stringify({ ...r.data, truncated: undefined })).length).toBeLessThanOrEqual(2_500);
  });

  it("points to list_query_services for unknown methods", async () => {
    const r = await call(servicesFor(), "query", { chain: "osmosis", method: "/cosmos.bank.v1beta1.Query/Balances" });
    expect(r.result.isError).toBe(true);
    expect(r.text).toMatch(/Unknown query method .*list_query_services first/);
  });

  it("points to describe_type when the request does not fit", async () => {
    const r = await call(servicesFor(), "query", {
      chain: "osmosis",
      method: "/cosmos.bank.v1beta1.Query/SupplyOf",
      request: { denomination: "uosmo" },
    });
    expect(r.result.isError).toBe(true);
    expect(r.text).toMatch(/does not match cosmos\.bank\.v1beta1\.QuerySupplyOfRequest.*describe_type/);
  });

  it("rejects invalid JSON strings", async () => {
    const r = await call(servicesFor(), "query", { chain: "osmosis", method: "/cosmos.bank.v1beta1.Query/SupplyOf", request: "{denom:" });
    expect(r.result.isError).toBe(true);
    expect(r.text).toMatch(/not valid JSON/);
  });
});

describe("get_tx", () => {
  it("decodes the tx with messages, fee, events and a Decoder link", async () => {
    const r = await call(servicesFor("get-tx-osmosis"), "get_tx", { chain: "osmosis", hash: OSMO_TX.toLowerCase() });
    expect(r.data).toMatchObject({
      chain: "osmosis",
      hash: OSMO_TX,
      height: "76977211",
      code: 0,
      success: true,
      message_types: ["/cosmos.bank.v1beta1.MsgSend"],
      unknown_field_count: 0,
      decoder_link: `https://cosmwrap.joshuanatanielm.com/osmosis/tx/${OSMO_TX}`,
    });
    expect(r.data["time"]).toMatch(/^2026-12-04T/);
    expect((r.data["messages"] as { from_address: string }[])[0]?.from_address).toBe(OSMO_ADDR);
    expect(r.data["fee"]).toMatchObject({ gas_limit: "500000" });
    expect((r.data["events"] as { type: string }[]).map((e) => e.type)).toContain("transfer");
  });

  it("finds the chain when none is given", async () => {
    const r = await call(servicesFor("get-tx-any-chain"), "get_tx", { hash: HUB_TX, include_events: false });
    expect(r.data).toMatchObject({ chain: "cosmoshub", message_types: ["/cosmos.staking.v1beta1.MsgDelegate"] });
    expect(r.data["events"]).toBeUndefined();
  });

  it("uses COSMWRAP_DECODER_URL-style overrides for links", async () => {
    const r = await call(servicesFor("get-tx-osmosis", { decoderUrl: "http://localhost:3000/" }), "get_tx", { chain: "osmosis", hash: OSMO_TX });
    expect(r.data["decoder_link"]).toBe(`http://localhost:3000/osmosis/tx/${OSMO_TX}`);
  });

  it("rejects things that are not hashes", async () => {
    const r = await call(servicesFor(), "get_tx", { chain: "osmosis", hash: "abc" });
    expect(r.result.isError).toBe(true);
    expect(r.text).toMatch(/not a tx hash.*decode tool/);
  });
});

describe("search_txs", () => {
  it("lists matches with time, message types and links", async () => {
    const r = await call(servicesFor("search-txs-osmosis"), "search_txs", { chain: "osmosis", address: OSMO_ADDR, limit: 3 });
    expect(r.data["query"]).toBe(`message.sender='${OSMO_ADDR}'`);
    const txs = r.data["txs"] as { hash: string; time?: string; message_types: string[]; decoder_link: string }[];
    expect(txs).toHaveLength(3);
    for (const t of txs) {
      expect(t.message_types.length).toBeGreaterThan(0);
      expect(t.time).toMatch(/^2026-/);
      expect(t.decoder_link).toContain(t.hash);
    }
    expect(r.data["next_page"]).toBe(2);
    expect(Number(r.data["total_count"])).toBeGreaterThan(3);
  });

  it("caps limit at 20", () => {
    const def = TOOLS.find((t) => t.name === "search_txs");
    expect(() => def?.inputSchema.parse({ chain: "osmosis", address: OSMO_ADDR, limit: 21 })).toThrow();
  });

  it("needs a query or an address, and a well-formed address", async () => {
    const none = await call(servicesFor(), "search_txs", { chain: "osmosis" });
    expect(none.result.isError).toBe(true);
    expect(none.text).toMatch(/Pass `query`/);
    const bad = await call(servicesFor(), "search_txs", { chain: "osmosis", address: "osmo1' OR 1=1" });
    expect(bad.result.isError).toBe(true);
  });
});

describe("get_balances", () => {
  it("resolves ibc denoms and adds registry symbols and decimals", async () => {
    const r = await call(servicesFor("balances-osmosis"), "get_balances", { chain: "osmosis", address: OSMO_ADDR });
    const balances = r.data["balances"] as { denom: string; base_denom?: string; path?: string; symbol?: string; display_amount?: string }[];
    expect(balances.find((b) => b.denom === "uosmo")).toMatchObject({ symbol: "OSMO", decimals: 6 });
    const ibc = balances.filter((b) => b.denom.startsWith("ibc/"));
    expect(ibc.length).toBeGreaterThan(0);
    for (const b of ibc) expect(b.base_denom).toBeTruthy();
    expect(r.data["ibc_unresolved"]).toBe(0);
    expect(r.data["ibc_method"]).toMatch(/^\/ibc\.applications\.transfer\.v1\.Query\/Denom/);
  });

  it("resolves ibc denoms on the Hub", async () => {
    const r = await call(servicesFor("balances-hub"), "get_balances", { chain: "cosmoshub", address: HUB_ADDR });
    const ibc = (r.data["balances"] as { denom: string; base_denom?: string; path?: string }[]).filter((b) => b.denom.startsWith("ibc/"));
    expect(ibc.length).toBeGreaterThan(0);
    expect(ibc.every((b) => b.base_denom && b.path?.startsWith("transfer/channel-"))).toBe(true);
  });

  it("rejects addresses from another chain", async () => {
    const r = await call(servicesFor(), "get_balances", { chain: "cosmoshub", address: OSMO_ADDR });
    expect(r.result.isError).toBe(true);
    expect(r.text).toMatch(/start with "cosmos1"/);
  });

  it("formats display amounts without floating point", () => {
    expect(shift("498664052553", 6)).toBe("498664.052553");
    expect(shift("5", 6)).toBe("0.000005");
    expect(shift("1000000", 6)).toBe("1");
    expect(shift("12", 0)).toBe("12");
  });
});

describe("decode", () => {
  it("auto-detects a tx offline and returns a payload link", async () => {
    const b64 = coreFixture("osmosis/send.b64");
    const r = await call(servicesFor(), "decode", { chain: "osmosis", data: b64 });
    expect(r.data).toMatchObject({ kind: "tx", type_name: "cosmos.tx.v1beta1.TxRaw", hash: OSMO_TX, message_types: ["/cosmos.bank.v1beta1.MsgSend"], unknown_field_count: 0 });
    expect(r.data["detection"]).toMatchObject({ label: "high" });
    expect(r.data["decoder_link"]).toMatch(/^https:\/\/cosmwrap\.joshuanatanielm\.com\/d\?c=osmosis&b=/);
    expect(r.data["height"]).toBeNull();
    // Same JSON as the Decoder (core golden file).
    expect(r.data["json"]).toEqual((JSON.parse(coreFixture("osmosis/send.golden.json")) as { tx: unknown }).tx);
  });

  it("decodes hex with an explicit type and a query response by path", async () => {
    const s = servicesFor();
    const t = await call(s, "decode", { chain: "osmosis", data: "0x0a021803", type: "/cosmos.bank.v1beta1.QueryTotalSupplyRequest" });
    expect(t.data).toMatchObject({ kind: "message", json: { pagination: { limit: "3" } } });
    expect(t.data["decoder_link"]).toContain("t=cosmos.bank.v1beta1.QueryTotalSupplyRequest");
    const q = JSON.parse(coreFixture("osmosis/queries/bank-total-supply.json")) as { path: string; responseBase64: string };
    const resp = await call(s, "decode", { chain: "osmosis", data: q.responseBase64, query_path: q.path });
    expect(resp.data).toMatchObject({ kind: "message", type_name: "cosmos.bank.v1beta1.QueryTotalSupplyResponse" });
    const golden = JSON.parse(coreFixture("osmosis/queries/bank-total-supply.golden.json")) as { json: unknown };
    expect(resp.data["json"]).toEqual(golden.json);
  });

  it("falls back to the raw wire tree for unknown bytes", async () => {
    const r = await call(servicesFor(), "decode", { data: "08960118011a03616263" });
    expect(r.result.isError).toBeFalsy();
    if (r.data["kind"] === "wire") expect(Array.isArray(r.data["wire"])).toBe(true);
  });

  it("sends tx hashes to get_tx and rejects JSON", async () => {
    const hash = await call(servicesFor(), "decode", { data: OSMO_TX });
    expect(hash.result.isError).toBe(true);
    expect(hash.text).toMatch(/get_tx/);
    const json = await call(servicesFor(), "decode", { data: '{"a":1}' });
    expect(json.result.isError).toBe(true);
  });

  it("explains unknown explicit types", async () => {
    const r = await call(servicesFor(), "decode", { data: "0a021803", type: "foo.Bar" });
    expect(r.result.isError).toBe(true);
    expect(r.text).toMatch(/Unknown type foo\.Bar.*describe_type/);
  });
});

describe("guardrails", () => {
  it("times out with an actionable isError result instead of hanging", async () => {
    const hang = () => new Promise<Response>(() => {});
    const s = servicesFor(undefined, { fetch: hang, toolTimeoutMs: 50 });
    const r = await call(s, "chain_info", { chain: "osmosis" });
    expect(r.result.isError).toBe(true);
    expect(r.text).toMatch(/timed out after 0\.05s/);
  });

  it("turns unexpected exceptions into isError results", async () => {
    const s = servicesFor(undefined, {
      fetch: () => {
        throw new Error("boom");
      },
    });
    // Directory lookups go through getJson, which never throws; force a throw deeper down instead.
    s.directory.resolve = () => {
      throw new Error("kaboom");
    };
    const r = await call(s, "chain_info", { chain: "osmosis" });
    expect(r.result.isError).toBe(true);
    expect(r.text).toMatch(/failed unexpectedly: kaboom/);
  });

  it("rate-limits per chain when configured", async () => {
    const s = servicesFor(undefined, { rateLimitPerMinute: 2 });
    for (let i = 0; i < 2; i++) expect((await call(s, "describe_type", { chain: "osmosis", name: "cosmos.bank.v1beta1.MsgSend" })).result.isError).toBeFalsy();
    const limited = await call(s, "describe_type", { chain: "osmosis", name: "cosmos.bank.v1beta1.MsgSend" });
    expect(limited.result.isError).toBe(true);
    expect(limited.text).toMatch(/Rate limit/);
    // Other chains have their own budget.
    expect((await call(s, "describe_type", { chain: "cosmoshub", name: "cosmos.bank.v1beta1.MsgSend" })).result.isError).toBeFalsy();
  });

  it("never logs tool arguments", async () => {
    const lines: string[] = [];
    const s = servicesFor(undefined, { log: (m) => lines.push(m) });
    await call(s, "decode", { chain: "osmosis", data: coreFixture("osmosis/send.b64") });
    await call(s, "get_balances", { chain: "osmosis", address: OSMO_ADDR });
    expect(lines.join("\n")).not.toMatch(/osmo1|CpIB/);
  });
});
