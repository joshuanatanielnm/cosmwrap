import { describe, expect, it } from "vitest";
import { EndpointPool, checkRpcHealth } from "./endpoints.js";
import type { Result } from "./types.js";

const fail = (message: string, code: "http" | "network" = "http"): Result<never> => ({
  ok: false,
  error: { code, message },
});

describe("EndpointPool", () => {
  it("fails over on 5xx and 429, then sticks to the healthy endpoint", async () => {
    let now = 0;
    const pool = new EndpointPool(["a", "b", "c"], { now: () => now });
    const calls: string[] = [];
    const r = await pool.run(async (url) => {
      calls.push(url);
      if (url === "a") return fail("HTTP 503");
      if (url === "b") return fail("HTTP 429");
      return { ok: true, value: url };
    });
    expect(r).toMatchObject({ ok: true, value: "c", endpoint: "c" });
    expect(calls).toEqual(["a", "b", "c"]);
    now = 1000;
    expect(pool.order()[0]).toBe("c");
    // penalties expire
    now = 120_000;
    expect(pool.order()).toEqual(["c", "a", "b"]);
  });

  it("does not retry on 4xx other than 429", async () => {
    const pool = new EndpointPool(["a", "b"]);
    const calls: string[] = [];
    const r = await pool.run(async (url) => {
      calls.push(url);
      return fail("HTTP 400");
    });
    expect(r.ok).toBe(false);
    expect(calls).toEqual(["a"]);
  });

  it("returns the last error when every endpoint fails", async () => {
    const pool = new EndpointPool(["a", "b"]);
    const r = await pool.run(async (url) => fail(`down ${url}`, "network"));
    expect(r).toMatchObject({ ok: false, error: { message: "down b" } });
  });
});

describe("checkRpcHealth", () => {
  const now = Date.parse("2026-12-05T00:00:00Z");
  const statusBody = (time: string, catching = false) =>
    new Response(
      JSON.stringify({
        result: { sync_info: { latest_block_height: "100", latest_block_time: time, catching_up: catching } },
      }),
    );

  it("is healthy with a recent block", async () => {
    const s = await checkRpcHealth("x", { fetch: async () => statusBody("2026-12-04T23:59:50Z"), now: () => now });
    expect(s).toMatchObject({ healthy: true, latestHeight: "100" });
  });

  it("is unhealthy when stale or catching up", async () => {
    const stale = await checkRpcHealth("x", { fetch: async () => statusBody("2026-12-04T20:00:00Z"), now: () => now });
    expect(stale.healthy).toBe(false);
    const catching = await checkRpcHealth("x", {
      fetch: async () => statusBody("2026-12-04T23:59:59Z", true),
      now: () => now,
    });
    expect(catching.healthy).toBe(false);
  });

  it("never throws on network errors", async () => {
    const s = await checkRpcHealth("x", {
      fetch: async () => {
        throw new Error("boom");
      },
    });
    expect(s).toMatchObject({ healthy: false });
  });
});
