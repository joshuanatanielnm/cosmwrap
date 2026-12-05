import { describe, expect, it } from "vitest";
import { MAX_QUERY_PAYLOAD, payloadFromParams, payloadLink, txLink } from "./links.js";

describe("share links", () => {
  it("builds tx links with uppercase hashes", () => {
    expect(txLink("osmosis", "ab".repeat(32), "https://x.test/")).toBe(`https://x.test/osmosis/tx/${"AB".repeat(32)}`);
  });

  it("round-trips payload links", () => {
    const bytes = new Uint8Array([0xfb, 0xff, 1, 2, 3]);
    const { url, fragment } = payloadLink("neutron", bytes, { typeName: "google.protobuf.Any", base: "https://x.test" });
    expect(fragment).toBe(false);
    const u = new URL(url);
    expect(u.pathname).toBe("/d");
    expect(u.searchParams.get("t")).toBe("google.protobuf.Any");
    expect(payloadFromParams(u.searchParams)).toEqual(bytes);
  });

  it("switches to a fragment link for large payloads", () => {
    const bytes = new Uint8Array(MAX_QUERY_PAYLOAD);
    const { url, fragment } = payloadLink("cosmoshub", bytes);
    expect(fragment).toBe(true);
    const u = new URL(url);
    expect(u.searchParams.get("b")).toBeNull();
    expect(payloadFromParams(u.searchParams, u.hash)).toEqual(bytes);
  });
});
