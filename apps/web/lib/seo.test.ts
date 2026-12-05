import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { homeJsonLd } from "@/components/json-ld";
import { FAQ } from "./faq";
import { absoluteUrl, SITE_URL } from "./site";

describe("seo", () => {
  it("builds absolute URLs without a doubled slash", () => {
    expect(SITE_URL.endsWith("/")).toBe(false);
    expect(absoluteUrl("/sitemap.xml")).toBe(`${SITE_URL}/sitemap.xml`);
    expect(absoluteUrl("d")).toBe(`${SITE_URL}/d`);
  });

  it("lists the home page and example tx pages, not payload links", () => {
    const urls = sitemap().map((e) => e.url);
    expect(urls[0]).toBe(`${SITE_URL}/`);
    expect(urls.every((u) => u.startsWith(SITE_URL))).toBe(true);
    expect(urls.some((u) => u.includes("/d?"))).toBe(false);
    expect(urls.filter((u) => /\/tx\/[0-9A-F]{64}$/.test(u))).toHaveLength(3);
  });

  it("points robots.txt at the sitemap and keeps OG images crawlable", () => {
    const r = robots();
    expect(r.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
    expect(JSON.stringify(r.rules)).not.toContain("/api");
  });

  it("publishes the FAQ as structured data", () => {
    const graph = homeJsonLd()["@graph"] as { "@type": string; mainEntity?: unknown[] }[];
    expect(graph.map((n) => n["@type"])).toEqual(["WebSite", "WebApplication", "FAQPage"]);
    expect(graph[2]?.mainEntity).toHaveLength(FAQ.length);
    expect(JSON.stringify(graph[1])).toContain("https://joshuanatanielm.com/");
  });
});
