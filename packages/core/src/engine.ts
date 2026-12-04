import type { Registry } from "@bufbuild/protobuf";
import { decodeTx, TX_RAW } from "./tx.js";
import { decodeQueryResponse } from "./query.js";
import { decodeAs } from "./walk.js";
import { detectType, DETECTION_THRESHOLD, type Detection } from "./detect.js";
import { wireTree, type WireField } from "./wire.js";
import type { DecodeResult, DecodedMessage, DecodedTx } from "./types.js";

export type AutoDecode =
  | { kind: "tx"; detection?: Detection; result: DecodedTx }
  | { kind: "message"; detection?: Detection; result: DecodedMessage }
  | { kind: "wire"; detection?: Detection; fields: WireField[] };

/** Decode bytes with an optional explicit type or query path; otherwise detect. */
export async function decodeBytes(
  registry: Registry,
  bytes: Uint8Array,
  opts: { typeName?: string; queryPath?: string } = {},
): Promise<DecodeResult<AutoDecode>> {
  if (opts.queryPath) {
    const r = decodeQueryResponse(registry, opts.queryPath, bytes);
    return r.ok ? { ok: true, value: { kind: "message", result: r.value } } : r;
  }
  if (opts.typeName) return decodeAsType(registry, opts.typeName, bytes);
  const detection = detectType(bytes, registry);
  if (!detection.winner || detection.confidence < DETECTION_THRESHOLD) {
    return { ok: true, value: { kind: "wire", detection, fields: wireTree(bytes) } };
  }
  const r = await decodeAsType(registry, detection.winner.typeName, bytes);
  if (!r.ok) return { ok: true, value: { kind: "wire", detection, fields: wireTree(bytes) } };
  return { ok: true, value: { ...r.value, detection } };
}

async function decodeAsType(registry: Registry, typeName: string, bytes: Uint8Array): Promise<DecodeResult<AutoDecode>> {
  if (typeName === TX_RAW) {
    const r = await decodeTx(bytes, registry);
    return r.ok ? { ok: true, value: { kind: "tx", result: r.value } } : r;
  }
  const desc = registry.getMessage(typeName);
  if (!desc) return { ok: false, error: `Unknown type ${typeName}` };
  try {
    return { ok: true, value: { kind: "message", result: decodeAs(desc, bytes, registry) } };
  } catch (e) {
    return { ok: false, error: `Does not decode as ${typeName}: ${e instanceof Error ? e.message : String(e)}` };
  }
}
