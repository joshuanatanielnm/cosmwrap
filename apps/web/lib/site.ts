/**
 * Public origin for absolute links in metadata, sitemap and structured data.
 * The domain is not chosen yet (JOS-5): set NEXT_PUBLIC_SITE_URL once it is.
 * Falls back to the Vercel production URL, then localhost.
 */
function resolveSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
  return raw.replace(/\/+$/, "");
}

export const SITE_URL = resolveSiteUrl();

/**
 * Only the production deployment should be indexed. Vercel previews set
 * VERCEL_ENV=preview; self-hosted builds can opt out with NEXT_PUBLIC_NOINDEX=1.
 */
export const SITE_INDEXABLE =
  process.env.NEXT_PUBLIC_NOINDEX !== "1" && (process.env.VERCEL_ENV === undefined || process.env.VERCEL_ENV === "production");

export const SITE_NAME = "Cosmwrap";
export const SITE_TITLE = "Cosmos Transaction Decoder";
export const SITE_TAGLINE = "Decode any Cosmos bytes into readable JSON.";
export const SITE_DESCRIPTION =
  "Paste a Cosmos tx hash, raw tx bytes, a protobuf Any or a query response and read it as JSON in your browser. Cosmos Hub, Osmosis, Neutron. Free, no wallet.";
export const SITE_KEYWORDS = [
  "Cosmwrap",
  "Cosmos decoder",
  "Cosmos tx decoder",
  "Cosmos SDK",
  "protobuf decoder",
  "decode Cosmos transaction",
  "TxRaw",
  "google.protobuf.Any",
  "ABCI query",
  "Cosmos Hub",
  "Osmosis",
  "Neutron",
  "CosmWasm",
  "MCP server",
];
export const MCP_PACKAGE = "@interchain/mcp";

export function absoluteUrl(path = "/"): string {
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Open Graph fields every page shares. Pages that set their own openGraph spread this first, since Next replaces nested metadata objects. */
export const OPEN_GRAPH_BASE = { type: "website", siteName: SITE_NAME, locale: "en_US" } as const;
