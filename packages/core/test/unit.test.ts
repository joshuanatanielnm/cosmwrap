import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { create, toBinary } from "@bufbuild/protobuf";
import { AnySchema } from "@bufbuild/protobuf/wkt";
import { BinaryWriter } from "@bufbuild/protobuf/wire";
import {
  decodeAs,
  decodeBytes,
  decodeQueryResponse,
  detectType,
  fromBase64,
  hintForString,
  listQueryMethods,
  parseWire,
  sniffInput,
  toBase64,
  toHex,
  TX_RAW,
  wireTree,
} from "../src/index.js";
import { FIXTURE_DIR, registryFor } from "./helpers.js";

const hub = () => registryFor("osmosis");

describe("sniffInput", () => {
  it("detects tx hashes, hex, base64, base64url, JSON and junk", () => {
    const hash = "AA6D5F0B2A78EDB769191CCC6628F625DF1CBD573F26B855C57046C26539CF17";
    expect(sniffInput(`  0x${hash.toLowerCase()}\n`)).toMatchObject({ kind: "txhash", hash });
    expect(sniffInput("0a 02 10 01")).toMatchObject({ kind: "hex" });
    expect(toHex((sniffInput("0x0a021001") as { bytes: Uint8Array }).bytes)).toBe("0a021001");
    const ambiguous = sniffInput("deadbeef");
    expect(ambiguous).toMatchObject({ kind: "hex" });
    expect((ambiguous as { alsoBase64?: Uint8Array }).alsoBase64).toBeDefined();
    expect(sniffInput("CgIQAQ==")).toMatchObject({ kind: "base64", urlSafe: false });
    expect(sniffInput("_-8")).toMatchObject({ kind: "base64", urlSafe: true });
    expect(sniffInput('{"a":1}')).toMatchObject({ kind: "json", json: { a: 1 } });
    expect(sniffInput("{oops")).toMatchObject({ kind: "invalid" });
    expect(sniffInput("hello world!")).toMatchObject({ kind: "invalid" });
    expect(sniffInput("   ")).toEqual({ kind: "empty" });
  });
});

describe("wire fallback", () => {
  it("builds a field tree from schema-less bytes", () => {
    const inner = new BinaryWriter().tag(1, 0).uint64(42n).tag(2, 2).string("hi").finish();
    const bytes = new BinaryWriter()
      .tag(1, 0).int32(150)
      .tag(2, 2).bytes(inner)
      .tag(3, 1).fixed64(7n)
      .tag(4, 5).fixed32(9)
      .tag(5, 2).string("osmo1abc")
      .finish();
    const t = wireTree(bytes);
    expect(t.map((f) => [f.field, f.wireType])).toEqual([[1, 0], [2, 2], [3, 1], [4, 5], [5, 2]]);
    expect(t[0]?.value).toBe("150");
    expect(t[1]?.nested?.map((f) => f.value)).toEqual(["42", toBase64(new TextEncoder().encode("hi"))]);
    expect(t[1]?.nested?.[1]?.text).toBe("hi");
    expect(t[4]?.text).toBe("osmo1abc");
  });

  it("rejects bytes that are not wire format", () => {
    expect(parseWire(new Uint8Array([0x0a, 0x05, 0x01]))).toBeUndefined(); // truncated
    expect(parseWire(new Uint8Array([0x0b]))).toBeUndefined(); // group start
    expect(wireTree(new Uint8Array([0xff, 0xff]))).toEqual([]);
  });
});

describe("detectType", () => {
  const registry = hub();

  it("falls back to the wire tree for random bytes", async () => {
    let seed = 7;
    const rand = new Uint8Array(64).map(() => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), seed & 0xff));
    const d = detectType(rand, registry);
    expect(d.label).not.toBe("high");
    const r = await decodeBytes(registry, rand);
    expect(r.ok && r.value.kind).toBe("wire");
  });

  it("recognises a bare Any and unwraps it", async () => {
    const send = registry.getMessage("cosmos.bank.v1beta1.MsgSend")!;
    const inner = new BinaryWriter().tag(1, 2).string("osmo1from").tag(2, 2).string("osmo1to").finish();
    void send;
    const any = toBinary(AnySchema, create(AnySchema, { typeUrl: "/cosmos.bank.v1beta1.MsgSend", value: inner }));
    const d = detectType(any, registry);
    expect(d.winner?.typeName).toBe("google.protobuf.Any");
    const r = await decodeBytes(registry, any);
    expect(r.ok && r.value.kind === "message" && r.value.result.json).toEqual({
      "@type": "/cosmos.bank.v1beta1.MsgSend",
      from_address: "osmo1from",
      to_address: "osmo1to",
    });
  });

  it("detects query responses and reports the methods that return them", () => {
    const q = JSON.parse(readFileSync(join(FIXTURE_DIR, "osmosis/queries/poolmanager-pool-1.json"), "utf8")) as {
      responseBase64: string;
    };
    const d = detectType(fromBase64(q.responseBase64), registry, { maxRunnersUp: 50 });
    expect(d.winner?.typeName).not.toBe(TX_RAW);
    // Several queries return `{ Any pool = 1 }`; only pool-shaped ones survive the interface check,
    // and the tie is reported as low confidence instead of a confident wrong answer.
    expect(d.winner?.stats.interfaceMatches).toBe(1);
    const tied = [d.winner, ...d.runnersUp].filter((c) => c?.stats.interfaceMatches === 1).map((c) => c?.typeName);
    expect(tied).toContain("osmosis.poolmanager.v1beta1.PoolResponse");
    expect(tied).not.toContain("cosmos.auth.v1beta1.QueryAccountResponse");
    expect(d.label).toBe("low");
  });

  it("lists query methods by path", () => {
    const paths = listQueryMethods(registry).map((m) => m.path);
    expect(paths).toContain("/cosmos.bank.v1beta1.Query/AllBalances");
    expect(decodeQueryResponse(registry, "/nope.Query/X", new Uint8Array()).ok).toBe(false);
  });
});

describe("Any handling", () => {
  const registry = hub();
  const anyDesc = registry.getMessage("google.protobuf.Any")!;
  const wrap = (typeUrl: string, value: Uint8Array) =>
    toBinary(AnySchema, create(AnySchema, { typeUrl, value }));

  it("reports Anys whose type is unknown and keeps their raw wire tree", () => {
    const r = decodeAs(anyDesc, wrap("/not.a.Type", new BinaryWriter().tag(1, 0).int32(1).finish()), registry);
    expect(r.unknownFieldCount).toBe(1);
    expect(r.issues[0]).toMatchObject({ kind: "unresolved_any" });
    expect(r.json).toMatchObject({ "@type": "/not.a.Type", "@unresolved": true });
  });

  it("stops at the nesting limit instead of recursing forever", () => {
    // MsgExec { msgs: [Any(MsgExec { msgs: [...] })] } nested 20 deep.
    let bytes = new Uint8Array();
    for (let i = 0; i < 20; i++) {
      const exec = new BinaryWriter().tag(1, 2).string("osmo1g").tag(2, 2).bytes(wrap("/cosmos.authz.v1beta1.MsgExec", bytes)).finish();
      bytes = exec;
    }
    const r = decodeAs(registry.getMessage("cosmos.authz.v1beta1.MsgExec")!, bytes, registry);
    expect(r.issues.some((i) => i.kind === "depth_limit")).toBe(true);
  });

  it("renders CosmWasm msg bytes as JSON", () => {
    const desc = registry.getMessage("cosmwasm.wasm.v1.MsgExecuteContract")!;
    const msg = new TextEncoder().encode('{"swap":{"min":"1"}}');
    const bytes = new BinaryWriter().tag(1, 2).string("osmo1s").tag(2, 2).string("osmo1c").tag(3, 2).bytes(msg).finish();
    const r = decodeAs(desc, bytes, registry);
    expect(r.json).toMatchObject({ msg: { swap: { min: "1" } } });
    expect(r.tree.children?.find((c) => c.name === "msg")?.hint).toContain("JSON");
  });

  it("counts unknown fields inside known messages", () => {
    const desc = registry.getMessage("cosmos.base.v1beta1.Coin")!;
    const bytes = new BinaryWriter().tag(1, 2).string("uosmo").tag(2, 2).string("5").tag(99, 0).int32(1).finish();
    const r = decodeAs(desc, bytes, registry);
    expect(r.unknownFieldCount).toBe(1);
    expect(r.issues[0]).toMatchObject({ kind: "unknown_field", path: "#99" });
  });
});

describe("hints", () => {
  it("labels addresses and denoms", () => {
    expect(hintForString("osmo1mw0ac6rwlp5r8wapwk3zs6g29h8fcscxqakdzw9emkne6c8wjp9q0t3v8t")).toBe("address (osmo)");
    expect(hintForString("cosmosvaloper1sjllsnramtg3ewxqwwrwjxfgc4n4ef9u2lcnj0")).toContain("validator");
    expect(hintForString(`ibc/${"A".repeat(64)}`)).toContain("IBC");
    expect(hintForString("hello")).toBeUndefined();
  });
});
