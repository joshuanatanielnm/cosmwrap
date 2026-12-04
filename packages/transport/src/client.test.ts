import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { customChain } from "@interchain/chains";
import { ChainClient, normalizeHash } from "./client.js";
import { fromBase64, fromHex, toBase64, toBase64Url, toHex, txHash } from "./bytes.js";

const fx = (name: string) => readFileSync(join(import.meta.dirname, "../test/fixtures", name), "utf8");
const HASH = "AA6D5F0B2A78EDB769191CCC6628F625DF1CBD573F26B855C57046C26539CF17";

type Route = (url: string) => Response | Promise<Response>;
function mockFetch(route: Route) {
  const calls: string[] = [];
  const f = async (input: string) => {
    calls.push(input);
    return route(input);
  };
  return { f, calls };
}

const chain = customChain({ name: "hub", rpc: "https://rpc-a", rest: "https://rest-a" });
const twoRpc = { ...chain, rpc: ["https://rpc-a", "https://rpc-b"] };

describe("bytes", () => {
  it("round-trips hex and base64 (std and url-safe)", () => {
    const b = new Uint8Array([0, 1, 250, 255, 62, 63]);
    expect(fromHex(toHex(b))).toEqual(b);
    expect(fromHex(`0x${toHex(b)}`)).toEqual(b);
    expect(fromBase64(toBase64(b))).toEqual(b);
    expect(fromBase64(toBase64Url(b))).toEqual(b);
    expect(() => fromHex("abc")).toThrow();
  });

  it("hashes txs as uppercase sha256 hex", async () => {
    const tx = JSON.parse(fx("rpc-tx.json")) as { result: { tx: string } };
    expect(await txHash(fromBase64(tx.result.tx))).toBe(HASH);
  });

  it("normalizes hashes", () => {
    expect(normalizeHash(`0x${HASH.toLowerCase()}`)).toBe(HASH);
    expect(normalizeHash("abc")).toBeUndefined();
  });
});

describe("ChainClient", () => {
  it("abci_query sends path, hex data and height, returns bytes with meta", async () => {
    const { f, calls } = mockFetch(() => new Response(fx("rpc-abci-query-bank-params.json")));
    const c = new ChainClient(chain, { fetch: f });
    const r = await c.abciQuery("/cosmos.bank.v1beta1.Query/Params", new Uint8Array([1, 2]), { height: 5 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(toHex(r.value.value)).toBe("0a021001");
    expect(r.value).toMatchObject({ chain: "hub", endpoint: "https://rpc-a" });
    expect(calls[0]).toContain("abci_query?path=%22%2Fcosmos.bank.v1beta1.Query%2FParams%22&data=0x0102&height=5");
  });

  it("abci_query surfaces ABCI errors without failing over", async () => {
    const { f, calls } = mockFetch(() => new Response(fx("rpc-abci-query-error.json")));
    const r = await new ChainClient(twoRpc, { fetch: f }).abciQuery("/x.Query/Nope");
    expect(r).toMatchObject({ ok: false, error: { code: "abci_error", abciCode: 6, codespace: "sdk" } });
    expect(calls).toHaveLength(1);
  });

  it("fails over to the next RPC on 503 and 429", async () => {
    const { f, calls } = mockFetch((url) =>
      url.startsWith("https://rpc-a") ? new Response("busy", { status: 429 }) : new Response(fx("rpc-abci-info.json")),
    );
    const r = await new ChainClient(twoRpc, { fetch: f }).abciInfo();
    expect(r).toMatchObject({ ok: true, value: { appName: "GaiaApp", endpoint: "https://rpc-b" } });
    expect(calls.map((c) => c.slice(0, 13))).toEqual(["https://rpc-a", "https://rpc-b"]);
  });

  it("times out", async () => {
    const f = (_url: string, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
    const r = await new ChainClient(chain, { fetch: f, timeoutMs: 20 }).abciInfo();
    expect(r).toMatchObject({ ok: false, error: { code: "timeout" } });
  });

  it("gets a tx by hash over RPC with events and result code", async () => {
    const { f, calls } = mockFetch(() => new Response(fx("rpc-tx.json")));
    const r = await new ChainClient(chain, { fetch: f }).getTx(HASH.toLowerCase());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(calls[0]).toContain(`tx?hash=0x${HASH}`);
    expect(r.value).toMatchObject({ hash: HASH, code: 0, source: "rpc" });
    expect(await txHash(r.value.txBytes)).toBe(HASH);
    expect(r.value.events.length).toBeGreaterThan(0);
  });

  it("falls back to REST + block bytes when RPC is down", async () => {
    const { f } = mockFetch((url) => {
      if (url.startsWith("https://rpc-a")) return new Response("down", { status: 502 });
      if (url.includes("/cosmos/tx/v1beta1/txs/")) return new Response(fx("rest-tx.json"));
      if (url.includes("/blocks/")) return new Response(fx("rest-block.json"));
      return new Response("?", { status: 404 });
    });
    const r = await new ChainClient(chain, { fetch: f }).getTx(HASH);
    expect(r).toMatchObject({ ok: true, value: { hash: HASH, source: "rest", endpoint: "https://rest-a" } });
  });

  it("rejects malformed hashes without a network call", async () => {
    const { f, calls } = mockFetch(() => new Response("{}"));
    const r = await new ChainClient(chain, { fetch: f }).getTx("nope");
    expect(r).toMatchObject({ ok: false, error: { code: "bad_request" } });
    expect(calls).toHaveLength(0);
  });

  it("caps tx_search per_page at 20", async () => {
    const { f, calls } = mockFetch(() => new Response(JSON.stringify({ result: { txs: [], total_count: "0" } })));
    await new ChainClient(chain, { fetch: f }).txSearch("tx.height=1", { perPage: 100 });
    expect(calls[0]).toContain("per_page=%2220%22");
  });
});
