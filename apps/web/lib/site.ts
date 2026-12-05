/** Public origin for absolute links in metadata. Placeholder domain until JOS-5 settles it. */
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const SITE_NAME = "Interchain Studio";
export const MCP_PACKAGE = "@interchain/mcp";
