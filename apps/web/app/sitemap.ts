import type { MetadataRoute } from "next";
import { txLink } from "@interchain/core";
import { EXAMPLES } from "@/lib/examples";
import { absoluteUrl, SITE_URL } from "@/lib/site";

/**
 * The home page plus the example tx pages, which are real mainnet txs with a
 * canonical URL. Payload links (/d) are noindex and stay out.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const txs = EXAMPLES.filter((ex) => !ex.queryPath && /^[0-9A-F]{64}$/i.test(ex.text)).map((ex) => ({
    url: txLink(ex.chain, ex.text, SITE_URL),
    changeFrequency: "yearly" as const,
    priority: 0.3,
  }));
  return [{ url: absoluteUrl("/"), changeFrequency: "weekly", priority: 1 }, ...txs];
}
