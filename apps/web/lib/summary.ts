import type { DecodeOutcome } from "./decode";
import { formatCoins, shortType } from "./format";

/** Small, serialisable description of a decode, for titles, unfurls and OG images. */
export interface DecodeSummary {
  chain: string;
  kind: "tx" | "message" | "wire";
  /** Short message type names for a tx, or the decoded type for a payload. */
  types: string[];
  fee?: string;
  memo?: string;
  hash?: string;
  height?: string;
  failed?: boolean;
}

export function summarize(o: Extract<DecodeOutcome, { status: "ok" }>): DecodeSummary {
  const d = o.decoded;
  if (d.kind === "tx") {
    const json = d.result.json as { auth_info?: { fee?: { amount?: unknown } }; body?: { memo?: string } };
    const s: DecodeSummary = {
      chain: o.chain,
      kind: "tx",
      types: d.result.messageTypes.map(shortType),
      fee: formatCoins(json.auth_info?.fee?.amount),
      hash: o.tx?.hash ?? d.result.hash,
    };
    if (json.body?.memo) s.memo = json.body.memo;
    if (o.tx) {
      s.height = o.tx.height;
      s.failed = o.tx.code !== 0;
    }
    return s;
  }
  if (d.kind === "message") return { chain: o.chain, kind: "message", types: [shortType(d.result.typeName)] };
  return { chain: o.chain, kind: "wire", types: [] };
}

/** `Delegate`, `Send + 2 more`. */
export function typesLabel(types: string[]): string {
  const names = types.map((t) => t.replace(/^Msg/, ""));
  if (names.length === 0) return "Raw protobuf";
  const first = names[0] ?? "";
  if (names.length === 1) return first;
  const distinct = [...new Set(names)];
  if (distinct.length === 1) return `${first} ×${names.length}`;
  return `${first} + ${names.length - 1} more`;
}
