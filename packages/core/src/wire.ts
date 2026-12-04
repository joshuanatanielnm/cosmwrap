import { BinaryReader, WireType } from "@bufbuild/protobuf/wire";
import { toBase64, toHex } from "./encoding.js";
import type { DecodeNode } from "./types.js";

export interface WireField {
  field: number;
  wireType: WireType;
  /** varint as decimal string; fixed32/64 as hex and decimal; length-delimited as base64. */
  value: string;
  /** Length-delimited content that parses as a nested message. */
  nested?: WireField[];
  /** Length-delimited content that is printable UTF-8. */
  text?: string;
}

const MAX_DEPTH = 12;
const utf8 = new TextDecoder("utf-8", { fatal: true });

/** Parse raw protobuf wire data with no schema. Returns [] if the bytes are not valid wire format. */
export function wireTree(bytes: Uint8Array, depth = 0): WireField[] {
  return parseWire(bytes, depth) ?? [];
}

/** Strict parse: undefined if the bytes are not a well-formed sequence of fields. */
export function parseWire(bytes: Uint8Array, depth = 0): WireField[] | undefined {
  const r = new BinaryReader(bytes);
  const out: WireField[] = [];
  try {
    while (r.pos < r.len) {
      const [no, wt] = r.tag();
      if (no < 1 || no > 536870911) return undefined;
      switch (wt) {
        case WireType.Varint:
          out.push({ field: no, wireType: wt, value: String(r.uint64()) });
          break;
        case WireType.Bit64: {
          const b = bytes.subarray(r.pos, r.pos + 8);
          const v = r.fixed64();
          out.push({ field: no, wireType: wt, value: `${String(v)} (0x${toHex(b)})` });
          break;
        }
        case WireType.Bit32: {
          const b = bytes.subarray(r.pos, r.pos + 4);
          const v = r.fixed32();
          out.push({ field: no, wireType: wt, value: `${v} (0x${toHex(b)})` });
          break;
        }
        case WireType.LengthDelimited: {
          const b = r.bytes();
          const f: WireField = { field: no, wireType: wt, value: toBase64(b) };
          const text = printable(b);
          if (text !== undefined) f.text = text;
          else if (depth < MAX_DEPTH && b.length > 0) {
            const nested = parseWire(b, depth + 1);
            if (nested?.length) f.nested = nested;
          }
          out.push(f);
          break;
        }
        default:
          return undefined; // groups and invalid wire types
      }
    }
  } catch {
    return undefined;
  }
  return out;
}

function printable(b: Uint8Array): string | undefined {
  if (b.length === 0) return "";
  try {
    const s = utf8.decode(b);
    // Printable text: no control characters except tab, newline and carriage return.
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if ((c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) || c === 0x7f) return undefined;
    }
    return s;
  } catch {
    return undefined;
  }
}

const WT_NAMES: Record<number, string> = { 0: "varint", 1: "fixed64", 2: "len", 5: "fixed32" };

export function wireTreeToNodes(fields: WireField[]): DecodeNode[] {
  return fields.map((f) => {
    const node: DecodeNode = { name: `#${f.field}`, typeName: `wire:${WT_NAMES[f.wireType] ?? f.wireType}`, unknown: true };
    if (f.nested) {
      node.children = wireTreeToNodes(f.nested);
      node.hint = "looks like a nested message";
    } else if (f.text !== undefined) {
      node.value = f.text;
      node.hint = "UTF-8 text";
    } else node.value = f.value;
    return node;
  });
}
