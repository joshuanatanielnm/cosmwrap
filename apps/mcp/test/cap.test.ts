import { describe, expect, it } from "vitest";
import { capJson, jsonBytes } from "../src/cap.js";
import { RateLimiter } from "../src/ratelimit.js";

describe("capJson", () => {
  it("leaves small values alone", () => {
    const v = { chain: "osmosis", items: [1, 2, 3] };
    const r = capJson(v, 1_000);
    expect(r.value).toBe(v);
    expect(r.cuts).toEqual([]);
  });

  it("keeps the first items of the biggest array and reports the cut", () => {
    const v = { chain: "osmosis", height: "1", response: { validators: Array.from({ length: 500 }, (_, i) => ({ moniker: `validator-${i}`, tokens: "1000000" })) } };
    const r = capJson(v, 5_000);
    expect(r.bytes).toBeLessThanOrEqual(5_000);
    expect(r.originalBytes).toBe(jsonBytes(v));
    expect(r.value.chain).toBe("osmosis");
    const kept = r.value.response.validators;
    expect(kept[0]).toEqual({ moniker: "validator-0", tokens: "1000000" });
    expect(r.cuts).toEqual([{ path: "response.validators", kept: kept.length, total: 500, unit: "items" }]);
    // The input is not mutated.
    expect(v.response.validators).toHaveLength(500);
  });

  it("cuts long nested strings when there is no array to shrink", () => {
    const v = { chain: "x", json: { wasm: "a".repeat(50_000) } };
    const r = capJson(v, 10_000);
    expect(r.bytes).toBeLessThanOrEqual(10_000);
    expect(r.value.json.wasm.endsWith("…[truncated]")).toBe(true);
    expect(r.cuts[0]).toMatchObject({ path: "json.wasm", unit: "chars", total: 50_000 });
  });

  it("handles several large arrays", () => {
    const big = (n: number) => Array.from({ length: n }, (_, i) => ({ i, pad: "x".repeat(50) }));
    const v = { chain: "x", a: big(300), b: { c: big(200) } };
    const r = capJson(v, 8_000);
    expect(r.bytes).toBeLessThanOrEqual(8_000);
    expect(r.value.a.length).toBeGreaterThan(0);
    expect(r.value.b.c.length).toBeGreaterThan(0);
  });
});

describe("RateLimiter", () => {
  it("allows `limit` calls per window per key", () => {
    let now = 0;
    const rl = new RateLimiter(2, 60_000, () => now);
    expect(rl.take("osmosis").ok).toBe(true);
    expect(rl.take("osmosis").ok).toBe(true);
    const third = rl.take("osmosis");
    expect(third).toEqual({ ok: false, retryAfterMs: 60_000 });
    expect(rl.take("neutron").ok).toBe(true);
    now = 60_000;
    expect(rl.take("osmosis").ok).toBe(true);
  });
});
