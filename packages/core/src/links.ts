import { fromBase64, toBase64Url } from "./encoding.js";

/**
 * Decoder share-link formats. These are a public contract (the MCP server
 * returns them, people paste them): change only with redirects.
 *
 *   /<chain>/tx/<HASH>                tx share link
 *   /d?c=<chain>&b=<base64url>[&t=]   payload link (re-decodes on open)
 *   /d?c=<chain>#b=<base64url>        fragment link for large payloads (never reaches the server)
 */
export const DEFAULT_DECODER_URL = "https://cosmwrap.joshuanatanielm.com";

/** Payloads whose base64url is longer than this use a fragment link. */
export const MAX_QUERY_PAYLOAD = 6000;

export function txLink(chain: string, hash: string, base = DEFAULT_DECODER_URL): string {
  return `${trim(base)}/${encodeURIComponent(chain)}/tx/${hash.toUpperCase()}`;
}

export function payloadLink(
  chain: string,
  bytes: Uint8Array,
  opts: { typeName?: string; queryPath?: string; base?: string } = {},
): { url: string; fragment: boolean } {
  const b = toBase64Url(bytes);
  const params = new URLSearchParams({ c: chain });
  if (opts.typeName) params.set("t", opts.typeName);
  if (opts.queryPath) params.set("q", opts.queryPath);
  const root = `${trim(opts.base ?? DEFAULT_DECODER_URL)}/d?${params.toString()}`;
  if (b.length > MAX_QUERY_PAYLOAD) return { url: `${root}#b=${b}`, fragment: true };
  return { url: `${root}&b=${b}`, fragment: false };
}

/** Read the payload from `b` in the query string or the `#b=` fragment. */
export function payloadFromParams(search: URLSearchParams, hash = ""): Uint8Array | undefined {
  const fromFragment = new URLSearchParams(hash.replace(/^#/, "")).get("b");
  const b = search.get("b") ?? fromFragment;
  if (!b) return undefined;
  try {
    return fromBase64(b);
  } catch {
    return undefined;
  }
}

function trim(url: string) {
  return url.replace(/\/+$/, "");
}
