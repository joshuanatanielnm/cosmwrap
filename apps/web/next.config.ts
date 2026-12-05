import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  // Share-link metadata and OG images decode on the server from the same
  // snapshots the browser fetches; make sure they ship with the functions.
  outputFileTracingIncludes: {
    "/*": ["./public/snapshots/**"],
  },
  async headers() {
    return [
      {
        source: "/snapshots/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
