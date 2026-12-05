import { ScalarType, type DescField, type DescMessage, type Registry } from "@bufbuild/protobuf";
import { BinaryReader, WireType } from "@bufbuild/protobuf/wire";
import { listQueryMethods } from "./query.js";
import { TX_RAW } from "./tx.js";

/** Bytes fields that hold another encoded message (so detection can look inside). */
const BYTES_AS: Record<string, Record<number, string>> = {
  [TX_RAW]: { 1: "cosmos.tx.v1beta1.TxBody", 2: "cosmos.tx.v1beta1.AuthInfo" },
};

export interface MatchStats {
  /** Wire data is consistent with the schema (types, UTF-8, nesting). */
  ok: boolean;
  /** Fields recognised, counted through nested messages. */
  fields: number;
  /** Top-level and nested fields not in the schema. */
  unknownFields: number;
  /** Any values whose type_url is not in the registry. */
  unresolvedAny: number;
  /** Any values whose type_url resolved (strong evidence for the shape). */
  resolvedAny: number;
  /** Anys whose packed type implements the interface the field accepts (cosmos_proto). */
  interfaceMatches: number;
  /** For an Any: the type it unpacks to. */
  anyType?: string;
  /** Share of bytes covered by known fields, 0..1. */
  coverage: number;
}

const utf8 = new TextDecoder("utf-8", { fatal: true });
const MAX_DEPTH = 24;

/** Check how well `bytes` fit `desc` without building a message. Never throws. */
export function matchMessage(bytes: Uint8Array, desc: DescMessage, registry: Registry, depth = 0): MatchStats {
  const stats: MatchStats = { ok: true, fields: 0, unknownFields: 0, unresolvedAny: 0, resolvedAny: 0, interfaceMatches: 0, coverage: 1 };
  if (depth > MAX_DEPTH) return stats;
  const r = new BinaryReader(bytes);
  let unknownBytes = 0;
  const anyParts: { typeUrl?: string; value?: Uint8Array } = {};
  try {
    while (r.pos < r.len) {
      const start = r.pos;
      const [no, wt] = r.tag();
      const field = desc.fields.find((f) => f.number === no);
      if (!field) {
        r.skip(wt, no);
        stats.unknownFields++;
        unknownBytes += r.pos - start;
        continue;
      }
      if (!checkField(r, wt, field, desc, registry, depth, stats, anyParts)) return fail();
      stats.fields++;
    }
  } catch {
    return fail();
  }
  if (desc.typeName === "google.protobuf.Any" && anyParts.typeUrl !== undefined) {
    const name = anyParts.typeUrl.slice(anyParts.typeUrl.lastIndexOf("/") + 1);
    const inner = registry.getMessage(name);
    if (!inner) stats.unresolvedAny++;
    else {
      const s = matchMessage(anyParts.value ?? new Uint8Array(), inner, registry, depth + 1);
      if (!s.ok) return fail();
      merge(stats, s);
      stats.resolvedAny++;
      stats.anyType = inner.typeName;
    }
  }
  stats.coverage = bytes.length ? 1 - unknownBytes / bytes.length : 1;
  return stats;

  function fail(): MatchStats {
    return { ok: false, fields: 0, unknownFields: 0, unresolvedAny: 0, resolvedAny: 0, interfaceMatches: 0, coverage: 0 };
  }
}

function merge(into: MatchStats, s: MatchStats) {
  into.fields += s.fields;
  into.unknownFields += s.unknownFields;
  into.unresolvedAny += s.unresolvedAny;
  into.resolvedAny += s.resolvedAny;
  into.interfaceMatches += s.interfaceMatches;
}

const COSMOS_PROTO_INTERFACE = 93001; // accepts_interface (FieldOptions), implements_interface (MessageOptions)

function optionStrings(options: { $unknown?: { no: number; data: Uint8Array }[] | undefined } | undefined, no: number): string[] {
  const out: string[] = [];
  for (const u of options?.$unknown ?? []) {
    if (u.no !== no) continue;
    try {
      out.push(new BinaryReader(u.data).string());
    } catch {
      /* ignore malformed option */
    }
  }
  return out;
}

const simple = (n: string) => n.slice(n.lastIndexOf(".") + 1);

/** True when the packed type implements the interface the Any field accepts. */
function implementsAccepted(field: DescField, inner: DescMessage): boolean {
  const accepts = optionStrings(field.proto.options, COSMOS_PROTO_INTERFACE).map(simple);
  if (!accepts.length) return false;
  const impl = optionStrings(inner.proto.options, COSMOS_PROTO_INTERFACE).map(simple);
  return impl.some((i) => accepts.includes(i));
}

function expectedWireType(field: DescField): WireType {
  const kind = field.fieldKind === "list" ? field.listKind : field.fieldKind;
  if (kind === "message" || field.fieldKind === "map") return WireType.LengthDelimited;
  if (kind === "enum") return WireType.Varint;
  const scalar = (field as { scalar: ScalarType }).scalar;
  switch (scalar) {
    case ScalarType.STRING:
    case ScalarType.BYTES:
      return WireType.LengthDelimited;
    case ScalarType.FIXED64:
    case ScalarType.SFIXED64:
    case ScalarType.DOUBLE:
      return WireType.Bit64;
    case ScalarType.FIXED32:
    case ScalarType.SFIXED32:
    case ScalarType.FLOAT:
      return WireType.Bit32;
    default:
      return WireType.Varint;
  }
}

function checkField(
  r: BinaryReader,
  wt: WireType,
  field: DescField,
  parent: DescMessage,
  registry: Registry,
  depth: number,
  stats: MatchStats,
  anyParts: { typeUrl?: string; value?: Uint8Array },
): boolean {
  const expected = expectedWireType(field);
  if (wt !== expected) {
    // Packed repeated scalars arrive length-delimited.
    if (field.fieldKind === "list" && field.listKind !== "message" && wt === WireType.LengthDelimited) {
      r.bytes();
      return true;
    }
    return false;
  }
  if (wt !== WireType.LengthDelimited) {
    if (field.fieldKind === "scalar" && field.scalar === ScalarType.BOOL) {
      const v = r.uint64();
      return v === 0n || v === 1n || v === "0" || v === "1";
    }
    r.skip(wt, field.number);
    return true;
  }
  const b = r.bytes();
  if (field.fieldKind === "map") return true; // entries are cheap to trust; values are rare in detection
  const kind = field.fieldKind === "list" ? field.listKind : field.fieldKind;
  if (kind === "message") {
    const msg = (field as { message: DescMessage }).message;
    const s = matchMessage(b, msg, registry, depth + 1);
    if (!s.ok) return false;
    merge(stats, s);
    if (s.anyType) {
      const inner = registry.getMessage(s.anyType);
      if (inner && implementsAccepted(field, inner)) stats.interfaceMatches++;
    }
    return true;
  }
  const scalar = (field as { scalar: ScalarType }).scalar;
  if (scalar === ScalarType.STRING) {
    try {
      const s = utf8.decode(b);
      if (parent.typeName === "google.protobuf.Any" && field.number === 1) anyParts.typeUrl = s;
      return true;
    } catch {
      return false;
    }
  }
  if (parent.typeName === "google.protobuf.Any" && field.number === 2) anyParts.value = b;
  const as = BYTES_AS[parent.typeName]?.[field.number];
  const asDesc = as ? registry.getMessage(as) : undefined;
  if (asDesc) {
    const s = matchMessage(b, asDesc, registry, depth + 1);
    if (!s.ok) return false;
    merge(stats, s);
  }
  return true;
}

export interface Candidate {
  typeName: string;
  score: number;
  stats: MatchStats;
  /** For query responses: the method paths that return this type. */
  methods?: string[];
}

export interface Detection {
  winner: Candidate | undefined;
  /** 0..1. Below `threshold`, callers should show the raw wire tree instead. */
  confidence: number;
  label: "high" | "medium" | "low";
  runnersUp: Candidate[];
}

export const DETECTION_THRESHOLD = 0.5;

/**
 * Guess the type of unlabelled bytes: TxRaw, then Any, then every query
 * response type in the registry. Each candidate is scored by how cleanly the
 * wire data fits its schema; ties lower the confidence.
 */
export function detectType(
  bytes: Uint8Array,
  registry: Registry,
  opts: { candidates?: string[]; maxRunnersUp?: number } = {},
): Detection {
  const byType = new Map<string, string[]>();
  const order = opts.candidates ?? [TX_RAW, "google.protobuf.Any"];
  for (const t of order) byType.set(t, []);
  if (!opts.candidates) {
    for (const { path, method } of listQueryMethods(registry)) {
      const list = byType.get(method.output.typeName) ?? [];
      list.push(path);
      byType.set(method.output.typeName, list);
    }
  }
  const scored: Candidate[] = [];
  for (const [typeName, methods] of byType) {
    const desc = registry.getMessage(typeName);
    if (!desc) continue;
    const stats = matchMessage(bytes, desc, registry);
    if (!stats.ok || stats.fields === 0) continue;
    const c: Candidate = { typeName, score: scoreOf(stats), stats };
    if (methods.length) c.methods = methods;
    scored.push(c);
  }
  // Stable sort keeps the preference order (TxRaw, Any, queries) for equal scores.
  // Rank: clean fit, then Anys that match their declared interface, then resolved Anys, then richer types.
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.stats.interfaceMatches - a.stats.interfaceMatches ||
      b.stats.resolvedAny - a.stats.resolvedAny ||
      b.stats.fields - a.stats.fields,
  );
  const winner = scored[0];
  if (!winner) return { winner: undefined, confidence: 0, label: "low", runnersUp: [] };
  const ties = scored.filter(
    (c) =>
      c.score === winner.score &&
      c.stats.interfaceMatches === winner.stats.interfaceMatches &&
      c.stats.resolvedAny === winner.stats.resolvedAny &&
      c.stats.fields === winner.stats.fields,
  ).length;
  let confidence = winner.score / ties;
  if (bytes.length < 8) confidence = Math.min(confidence, 0.6); // tiny payloads fit too many types
  const label = confidence >= 0.9 ? "high" : confidence >= DETECTION_THRESHOLD ? "medium" : "low";
  return { winner, confidence, label, runnersUp: scored.slice(1, 1 + (opts.maxRunnersUp ?? 5)) };
}

function scoreOf(s: MatchStats): number {
  // Clean decodes score by coverage; unknown fields and unresolved Anys cost.
  let score = s.coverage;
  if (s.unknownFields) score *= 0.5;
  if (s.unresolvedAny) score *= 0.8;
  return score;
}
