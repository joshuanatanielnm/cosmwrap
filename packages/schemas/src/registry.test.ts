import { describe, expect, it } from "vitest";
import { create } from "@bufbuild/protobuf";
import { FileDescriptorProtoSchema, FieldDescriptorProto_Type, type FileDescriptorProto } from "@bufbuild/protobuf/wkt";
import { buildRegistry, parseDescriptorSet, serializeDescriptorSet } from "./registry.js";
import { pickSnapshot, type SnapshotManifest } from "./snapshots.js";

const file = (name: string, pkg: string, deps: string[], fields: { name: string; typeName?: string }[]): FileDescriptorProto =>
  create(FileDescriptorProtoSchema, {
    name,
    package: pkg,
    syntax: "proto3",
    dependency: deps,
    messageType: [
      {
        name: "M",
        field: fields.map((f, i) => ({
          name: f.name,
          number: i + 1,
          label: 1,
          type: f.typeName ? FieldDescriptorProto_Type.MESSAGE : FieldDescriptorProto_Type.STRING,
          ...(f.typeName ? { typeName: f.typeName } : {}),
        })),
      },
    ],
  });

describe("buildRegistry", () => {
  it("orders by dependency, strips option-only imports, drops unresolvable files", () => {
    const b = file("b.proto", "b", ["a.proto", "gogoproto/gogo.proto"], [{ name: "x", typeName: ".a.M" }]);
    const a = file("a.proto", "a", ["google/protobuf/any.proto"], [{ name: "any", typeName: ".google.protobuf.Any" }]);
    const broken = file("c.proto", "c", ["missing.proto"], [{ name: "y", typeName: ".missing.T" }]);
    const { registry, report } = buildRegistry([b, broken, a]);
    expect(registry.getMessage("b.M")).toBeDefined();
    expect(registry.getMessage("a.M")).toBeDefined();
    expect(registry.getMessage("c.M")).toBeUndefined();
    expect(report.strippedImports).toEqual([{ file: "b.proto", import: "gogoproto/gogo.proto" }]);
    expect(report.dropped.map((d) => d.file)).toEqual(["c.proto"]);
  });

  it("first file wins on duplicate names and WKTs come from @bufbuild", () => {
    const a1 = file("a.proto", "a", [], [{ name: "one" }]);
    const a2 = file("a.proto", "a", [], [{ name: "one" }, { name: "two" }]);
    const { registry } = buildRegistry([a1], [a2]);
    expect(registry.getMessage("a.M")?.fields).toHaveLength(1);
    expect(registry.getMessage("google.protobuf.Timestamp")).toBeDefined();
  });

  it("round-trips through bytes", () => {
    const bytes = serializeDescriptorSet([file("a.proto", "a", [], [{ name: "one" }])]);
    expect(parseDescriptorSet(bytes).file[0]?.name).toBe("a.proto");
  });
});

describe("pickSnapshot", () => {
  const entry = (appVersion: string, createdAt: string) => ({
    chain: "osmosis", chainId: "osmosis-1", appName: "x", appVersion, file: `${appVersion}.binpb`,
    sha256: "", fileCount: 1, bytes: 1, source: "manual" as const, height: "1", createdAt,
  });
  const m: SnapshotManifest = { version: 1, snapshots: [entry("31.0.0", "2026-11-01"), entry("32.0.2", "2026-12-01")] };
  it("prefers the exact app version, else the newest", () => {
    expect(pickSnapshot(m, "osmosis", "31.0.0")).toMatchObject({ exact: true, entry: { appVersion: "31.0.0" } });
    expect(pickSnapshot(m, "osmosis", "33.0.0")).toMatchObject({ exact: false, entry: { appVersion: "32.0.2" } });
    expect(pickSnapshot(m, "neutron")).toBeUndefined();
  });
});
