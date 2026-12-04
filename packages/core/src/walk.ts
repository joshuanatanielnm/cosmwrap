import {
  ScalarType,
  fromBinary,
  toJson,
  type DescField,
  type DescMessage,
  type JsonObject,
  type JsonValue,
  type Registry,
} from "@bufbuild/protobuf";
import { reflect, isReflectMessage, type ReflectMessage } from "@bufbuild/protobuf/reflect";
import type { UnknownField } from "@bufbuild/protobuf";
import { toBase64 } from "./encoding.js";
import type { DecodeIssue, DecodeNode, DecodedMessage } from "./types.js";
import { wireTree, wireTreeToNodes } from "./wire.js";
import { hintForString } from "./hints.js";

export const MAX_ANY_DEPTH = 16;

interface Ctx {
  registry: Registry;
  issues: DecodeIssue[];
  unknown: number;
  anyDepth: number;
}

/** Decode bytes as the given message type into JSON + tree. Throws only on malformed wire data. */
export function decodeAs(desc: DescMessage, bytes: Uint8Array, registry: Registry, path = ""): DecodedMessage {
  const msg = fromBinary(desc, bytes, { readUnknownFields: true });
  return walkRoot(reflect(desc, msg), registry, path);
}

export function walkRoot(r: ReflectMessage, registry: Registry, path = ""): DecodedMessage {
  const ctx: Ctx = { registry, issues: [], unknown: 0, anyDepth: 0 };
  const { json, children } = walkMessage(r, ctx, path);
  return {
    typeName: r.desc.typeName,
    json,
    tree: { name: r.desc.name, typeName: r.desc.typeName, children },
    unknownFieldCount: ctx.unknown,
    issues: ctx.issues,
  };
}

function join(path: string, name: string) {
  return name.startsWith("[") ? `${path}${name}` : path ? `${path}.${name}` : name;
}

function walkMessage(r: ReflectMessage, ctx: Ctx, path: string): { json: JsonValue; children: DecodeNode[] } {
  const typeName = r.desc.typeName;
  if (typeName === "google.protobuf.Any") return walkAny(r, ctx, path);
  if (typeName.startsWith("google.protobuf.")) {
    // Well-known types have a standard JSON form (Timestamp -> RFC 3339 etc.).
    const json = toJson(r.desc, r.message, { registry: ctx.registry });
    return { json, children: [{ name: "value", typeName, value: JSON.stringify(json) }] };
  }
  const json: JsonObject = {};
  const children: DecodeNode[] = [];
  for (const field of r.sortedFields) {
    if (!r.isSet(field)) continue;
    const fpath = join(path, field.name);
    const { json: v, node } = walkField(r, field, ctx, fpath);
    json[field.name] = v;
    children.push(node);
  }
  const unknown = r.getUnknown();
  if (unknown?.length) {
    for (const u of unknown) {
      ctx.unknown++;
      ctx.issues.push({ kind: "unknown_field", path: join(path, `#${u.no}`), detail: `field ${u.no} (wire type ${u.wireType}) not in ${typeName}` });
      children.push(unknownFieldNode(u));
    }
    json["@unknown_fields"] = unknown.map((u) => ({ no: u.no, wire_type: u.wireType, data: toBase64(u.data) }));
  }
  return { json, children };
}

function unknownFieldNode(u: UnknownField): DecodeNode {
  const nested = wireTreeToNodes(wireTree(u.data));
  const node: DecodeNode = { name: `#${u.no}`, typeName: `wire:${u.wireType}`, unknown: true, hint: "not in schema" };
  if (nested.length) node.children = nested;
  else node.value = toBase64(u.data);
  return node;
}

function walkField(r: ReflectMessage, field: DescField, ctx: Ctx, path: string): { json: JsonValue; node: DecodeNode } {
  switch (field.fieldKind) {
    case "list": {
      const list = r.get(field);
      const items: JsonValue[] = [];
      const children: DecodeNode[] = [];
      let i = 0;
      for (const item of list) {
        const ipath = `${path}[${i}]`;
        const v = renderValue(field, item, ctx, ipath, `[${i}]`);
        items.push(v.json);
        children.push(v.node);
        i++;
      }
      return { json: items, node: { name: field.name, typeName: listTypeName(field), children } };
    }
    case "map": {
      const map = r.get(field);
      const obj: JsonObject = {};
      const children: DecodeNode[] = [];
      for (const [k, item] of map) {
        const key = String(k);
        const v = renderValue(field, item, ctx, `${path}[${JSON.stringify(key)}]`, key);
        obj[key] = v.json;
        children.push(v.node);
      }
      return { json: obj, node: { name: field.name, typeName: "map", children } };
    }
    default:
      return renderValue(field, r.get(field), ctx, path, field.name);
  }
}

function listTypeName(field: DescField): string {
  if (field.fieldKind !== "list") return "list";
  if (field.listKind === "message") return `repeated ${field.message.typeName}`;
  if (field.listKind === "enum") return `repeated ${field.enum.typeName}`;
  return `repeated ${ScalarType[field.scalar].toLowerCase()}`;
}

/** Render one value of a field (singular value, list item or map value). */
function renderValue(field: DescField, value: unknown, ctx: Ctx, path: string, name: string): { json: JsonValue; node: DecodeNode } {
  const kind =
    field.fieldKind === "list" ? field.listKind : field.fieldKind === "map" ? field.mapKind : field.fieldKind;
  if (kind === "message") {
    if (!isReflectMessage(value)) return { json: null, node: { name, value: null } };
    const { json, children } = walkMessage(value, ctx, path);
    return { json, node: { name, typeName: value.desc.typeName, children } };
  }
  if (kind === "enum") {
    const en = field.fieldKind === "list" || field.fieldKind === "map" || field.fieldKind === "enum" ? field.enum : undefined;
    const num = value as number;
    const v = en?.values.find((x) => x.number === num);
    const json = v ? v.name : num;
    return { json, node: { name, typeName: en?.typeName ?? "enum", value: json } };
  }
  const scalar = (field as { scalar?: ScalarType }).scalar ?? ScalarType.STRING;
  return renderScalar(field, scalar, value, ctx, path, name);
}

function renderScalar(
  field: DescField,
  scalar: ScalarType,
  value: unknown,
  ctx: Ctx,
  path: string,
  name: string,
): { json: JsonValue; node: DecodeNode } {
  const typeName = ScalarType[scalar].toLowerCase();
  switch (scalar) {
    case ScalarType.BYTES: {
      const bytes = value as Uint8Array;
      const asJson = maybeJsonPayload(field, bytes);
      if (asJson !== undefined) {
        return {
          json: asJson,
          node: { name, typeName: "bytes", value: JSON.stringify(asJson), hint: "JSON payload (CosmWasm)" },
        };
      }
      return { json: toBase64(bytes), node: { name, typeName, value: toBase64(bytes) } };
    }
    case ScalarType.INT64:
    case ScalarType.UINT64:
    case ScalarType.SINT64:
    case ScalarType.FIXED64:
    case ScalarType.SFIXED64:
      return { json: String(value), node: { name, typeName, value: String(value) } };
    case ScalarType.FLOAT:
    case ScalarType.DOUBLE: {
      const n = value as number;
      const json = Number.isFinite(n) ? n : String(n);
      return { json, node: { name, typeName, value: json } };
    }
    case ScalarType.STRING: {
      const s = value as string;
      const node: DecodeNode = { name, typeName, value: s };
      const hint = hintForString(s);
      if (hint) node.hint = hint;
      return { json: s, node };
    }
    default: {
      const v = value as number | boolean;
      void ctx;
      void path;
      return { json: v, node: { name, typeName, value: v } };
    }
  }
}

/** CosmWasm carries contract messages as raw JSON bytes: show them as JSON. */
function maybeJsonPayload(field: DescField, bytes: Uint8Array): JsonValue | undefined {
  if (!field.parent.typeName.startsWith("cosmwasm.") || bytes.length === 0) return undefined;
  const first = bytes[0];
  if (first !== 0x7b && first !== 0x5b) return undefined; // { or [
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as JsonValue;
  } catch {
    return undefined;
  }
}

function walkAny(r: ReflectMessage, ctx: Ctx, path: string): { json: JsonValue; children: DecodeNode[] } {
  const typeUrlField = r.desc.fields.find((f) => f.number === 1);
  const valueField = r.desc.fields.find((f) => f.number === 2);
  const typeUrl = typeUrlField && r.isSet(typeUrlField) ? (r.get(typeUrlField) as string) : "";
  const value = valueField && r.isSet(valueField) ? (r.get(valueField) as Uint8Array) : new Uint8Array();
  const typeName = typeUrl.slice(typeUrl.lastIndexOf("/") + 1);
  const desc = typeName ? ctx.registry.getMessage(typeName) : undefined;
  const typeNode: DecodeNode = { name: "@type", typeName: "string", value: typeUrl };

  if (!desc) {
    ctx.unknown++;
    ctx.issues.push({ kind: "unresolved_any", path, detail: `type ${typeUrl || "(empty)"} is not in the registry` });
    const wire = wireTreeToNodes(wireTree(value));
    return {
      json: { "@type": typeUrl, "@unresolved": true, value: toBase64(value) },
      children: [typeNode, { name: "value", unknown: true, hint: "unknown type, raw wire data", ...(wire.length ? { children: wire } : { value: toBase64(value) }) }],
    };
  }
  if (ctx.anyDepth >= MAX_ANY_DEPTH) {
    ctx.issues.push({ kind: "depth_limit", path, detail: `Any nesting deeper than ${MAX_ANY_DEPTH}` });
    return { json: { "@type": typeUrl, value: toBase64(value) }, children: [typeNode] };
  }
  ctx.anyDepth++;
  try {
    const inner = reflect(desc, fromBinary(desc, value, { readUnknownFields: true }));
    const { json, children } = walkMessage(inner, ctx, path);
    const obj: JsonObject =
      json !== null && typeof json === "object" && !Array.isArray(json) ? { "@type": typeUrl, ...json } : { "@type": typeUrl, value: json };
    return { json: obj, children: [typeNode, ...children] };
  } finally {
    ctx.anyDepth--;
  }
}
