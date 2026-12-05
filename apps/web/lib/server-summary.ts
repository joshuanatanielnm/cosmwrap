import { cacheLife } from "next/cache";
import { fromBase64, toBase64 } from "@interchain/core";
import { findChain } from "./chains";
import { runDecode } from "./decode";
import { serverLoader } from "./schemas-server";
import { summarize, type DecodeSummary } from "./summary";

/**
 * Decode a tx by hash on the server, for share-link titles and OG images.
 * Found txs are immutable, so they cache for days; misses retry within minutes
 * (the tx may not be indexed yet). Network errors throw and are not cached.
 */
async function cachedTxSummary(chain: string, hash: string): Promise<DecodeSummary | null> {
  "use cache";
  const info = findChain(chain);
  if (!info) {
    cacheLife("days");
    return null;
  }
  const o = await runDecode({ chain: info, text: hash }, { loader: serverLoader });
  if (o?.status === "ok") {
    cacheLife("days");
    return summarize(o);
  }
  if (o?.status === "error" && o.code === "network") throw new Error(o.message);
  cacheLife("minutes");
  return null;
}

export async function txSummary(chain: string, hash: string): Promise<DecodeSummary | null> {
  try {
    return await cachedTxSummary(chain, hash.toUpperCase());
  } catch {
    return null;
  }
}

/** Decode a payload link's bytes on the server (no network: snapshots only). */
export async function payloadSummary(
  chain: string,
  b64: string,
  opts: { typeName?: string; queryPath?: string },
): Promise<DecodeSummary | null> {
  const info = findChain(chain);
  if (!info) return null;
  let text: string;
  try {
    // Re-encode as standard base64 so the input sniffer reads it as bytes.
    const bytes = fromBase64(b64);
    text = toBase64(bytes);
  } catch {
    return null;
  }
  try {
    const o = await runDecode({ chain: info, text, ...opts }, { loader: serverLoader });
    return o?.status === "ok" ? summarize(o) : null;
  } catch {
    return null;
  }
}
