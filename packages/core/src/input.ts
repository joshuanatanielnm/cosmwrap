import { fromBase64, fromHex } from "./encoding.js";

export type SniffedInput =
  | { kind: "empty" }
  | { kind: "txhash"; hash: string; /** The same text read as 32 raw bytes, in case it was not a hash. */ bytes: Uint8Array }
  | { kind: "hex"; bytes: Uint8Array; /** Set when the text is also valid base64. */ alsoBase64?: Uint8Array }
  | { kind: "base64"; bytes: Uint8Array; urlSafe: boolean }
  | { kind: "json"; json: unknown }
  | { kind: "invalid"; reason: string };

/**
 * Guess what the user pasted. Order: JSON, tx hash (64 hex chars), hex
 * (`0x` prefix or only hex digits), base64 / base64url.
 */
export function sniffInput(text: string): SniffedInput {
  const t = text.trim();
  if (!t) return { kind: "empty" };
  if (t.startsWith("{") || t.startsWith("[")) {
    try {
      return { kind: "json", json: JSON.parse(t) as unknown };
    } catch {
      return { kind: "invalid", reason: "Looks like JSON but does not parse" };
    }
  }
  const compact = t.replace(/\s+/g, "");
  const noPrefix = compact.replace(/^0x/i, "");
  const isHex = /^[0-9a-fA-F]*$/.test(noPrefix) && noPrefix.length % 2 === 0 && noPrefix.length > 0;
  if (isHex && noPrefix.length === 64) {
    return { kind: "txhash", hash: noPrefix.toUpperCase(), bytes: fromHex(noPrefix) };
  }
  if (isHex) {
    const out: SniffedInput = { kind: "hex", bytes: fromHex(noPrefix) };
    if (!/^0x/i.test(compact) && /^[A-Za-z0-9+/]+={0,2}$/.test(compact) && compact.length % 4 === 0) {
      try {
        out.alsoBase64 = fromBase64(compact);
      } catch {
        /* not base64 */
      }
    }
    return out;
  }
  if (/^[A-Za-z0-9+/_-]+={0,2}$/.test(compact)) {
    try {
      return { kind: "base64", bytes: fromBase64(compact), urlSafe: /[-_]/.test(compact) };
    } catch {
      return { kind: "invalid", reason: "Not valid base64" };
    }
  }
  return { kind: "invalid", reason: "Expected base64, hex, a tx hash or JSON" };
}
