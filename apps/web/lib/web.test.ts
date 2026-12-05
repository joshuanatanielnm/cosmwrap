import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { payloadLink, toBase64 } from "@interchain/core";
import { SchemaLoader, type SnapshotManifest, type SnapshotStore } from "@interchain/schemas";
import { describe, expect, it } from "vitest";
import { scrubUrl } from "./analytics";
import { findChain } from "./chains";
import { runDecode } from "./decode";
import { formatCoin, formatCoins, shortType } from "./format";
import { payloadParams, txParams } from "./params";
import { summarize, typesLabel } from "./summary";

const snapshotDir = dirname(fileURLToPath(import.meta.resolve("@interchain/schemas/snapshots/manifest.json")));
const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../packages/core/test/fixtures");
const store: SnapshotStore = {
  manifest: async () => JSON.parse(await readFile(join(snapshotDir, "manifest.json"), "utf8")) as SnapshotManifest,
  read: async (e) => new Uint8Array(await readFile(join(snapshotDir, e.file))),
};
const loader = new SchemaLoader({ snapshots: store });
const chain = (name: string) => findChain(name)!;

describe("runDecode (offline payloads)", () => {
  it("decodes raw tx bytes and summarises them", async () => {
    const text = (await readFile(join(fixtures, "cosmoshub/delegate.b64"), "utf8")).trim();
    const o = await runDecode({ chain: chain("cosmoshub"), text }, { loader });
    expect(o?.status).toBe("ok");
    if (o?.status !== "ok") return;
    expect(o.format).toBe("base64");
    expect(o.decoded.kind).toBe("tx");
    const s = summarize(o);
    expect(s.types).toEqual(["MsgDelegate"]);
    expect(typesLabel(s.types)).toBe("Delegate");
    expect(s.fee).toMatch(/ATOM$/);
  });

  it("decodes a query response with a pinned method path", async () => {
    const q = JSON.parse(await readFile(join(fixtures, "osmosis/queries/poolmanager-pool-1.json"), "utf8")) as {
      path: string;
      responseBase64: string;
    };
    const o = await runDecode({ chain: chain("osmosis"), text: q.responseBase64, queryPath: q.path }, { loader });
    expect(o?.status).toBe("ok");
    if (o?.status === "ok" && o.decoded.kind === "message") {
      expect(o.decoded.result.typeName).toBe("osmosis.poolmanager.v1beta1.PoolResponse");
      expect(o.decoded.result.unknownFieldCount).toBe(0);
    }
  });

  it("reads the base64url bytes a payload link carries", async () => {
    const text = (await readFile(join(fixtures, "osmosis/createposition.b64"), "utf8")).trim();
    const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    const url = new URL(payloadLink("osmosis", bytes, { typeName: "cosmos.tx.v1beta1.TxRaw" }).url);
    const p = payloadParams.parse(Object.fromEntries(url.searchParams));
    const o = await runDecode({ chain: chain(p.c), text: p.b!, typeName: p.t! }, { loader });
    expect(o?.status === "ok" && o.decoded.kind === "tx" && toBase64(o.bytes)).toBe(text);
  });

  it("explains JSON and junk input instead of failing", async () => {
    const json = await runDecode({ chain: chain("cosmoshub"), text: '{"a":1}' }, { loader });
    expect(json).toMatchObject({ status: "error", code: "json" });
    const junk = await runDecode({ chain: chain("cosmoshub"), text: "not bytes!" }, { loader });
    expect(junk).toMatchObject({ status: "error", code: "invalid" });
    expect(await runDecode({ chain: chain("cosmoshub"), text: "  " }, { loader })).toBeUndefined();
  });
});

describe("share-link params", () => {
  it("validates tx links", () => {
    expect(txParams.safeParse({ chain: "osmosis", hash: "0x" + "ab".repeat(32) }).data?.hash).toBe("AB".repeat(32));
    expect(txParams.safeParse({ chain: "juno", hash: "AB".repeat(32) }).success).toBe(false);
    expect(txParams.safeParse({ chain: "osmosis", hash: "nope" }).success).toBe(false);
  });

  it("rejects odd payload params", () => {
    expect(payloadParams.safeParse({ c: "neutron", b: "CJUd", q: "/a.b.Query/Pool" }).success).toBe(true);
    expect(payloadParams.safeParse({ c: "neutron", t: "<script>" }).success).toBe(false);
  });
});

describe("analytics", () => {
  it("strips bytes and hashes from URLs", () => {
    expect(scrubUrl("https://x.dev/d?c=osmosis&b=CJUd#b=zzz")).toBe("https://x.dev/d");
    expect(scrubUrl("https://x.dev/osmosis/tx/ABCD")).toBe("https://x.dev/osmosis/tx/[hash]");
  });
});

describe("format", () => {
  it("formats coins and types", () => {
    expect(formatCoin({ denom: "uatom", amount: "5216" })).toBe("0.005216 ATOM");
    expect(formatCoin({ denom: "uosmo", amount: "12000000" })).toBe("12 OSMO");
    expect(formatCoins([])).toBe("no fee");
    expect(shortType("/cosmos.bank.v1beta1.MsgSend")).toBe("MsgSend");
    expect(typesLabel(["MsgSend", "MsgSend"])).toBe("Send ×2");
    expect(typesLabel(["MsgSend", "MsgDelegate", "MsgVote"])).toBe("Send + 2 more");
  });
});
