import type { MetadataRoute } from "next";
import { absoluteUrl, SITE_INDEXABLE } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  if (!SITE_INDEXABLE) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    // /api/og stays crawlable: link-preview bots (X, Slack) honour robots.txt when fetching card images.
    rules: { userAgent: "*", allow: "/", disallow: ["/snapshots/"] },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
