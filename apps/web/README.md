# Decoder web app

Next.js 16 app for the Cosmwrap Decoder. Decoding runs in the browser with `@interchain/core`; the server only renders share-link metadata and OG images.

```bash
pnpm --filter web dev     # http://localhost:3000 (copies descriptor snapshots into public/snapshots first)
pnpm --filter web build
pnpm --filter web test    # offline unit tests for the decode pipeline, params and analytics scrubbing
```

## Routes

| Route | What it does |
|---|---|
| `/` | Paste box, chain picker, examples, "Ask your agent" MCP panel |
| `/<chain>/tx/<HASH>` | Tx share link. Server decodes the tx for title, description and OG image (cached for days) |
| `/d?c=<chain>&b=<base64url>[&t=<type>][&q=<query path>]` | Payload share link, re-decodes on open; OG image via `/api/og` |
| `/d?c=<chain>#b=<base64url>` | Same for payloads over 6 KB; the bytes stay in the fragment and never reach the server |

Link formats are a public contract shared with the MCP server (`packages/core/src/links.ts`). Change them only with redirects.

## Notes

- Snapshots (`public/snapshots`) are copied from `@interchain/schemas` by `scripts/copy-snapshots.mjs` and are git-ignored. Each chain's file (50 to 170 KB compressed) loads the first time that chain is used.
- Analytics is Vercel Web Analytics (cookie-free). Events: `decode`, `decode_error`, `share_click`, `link_open`, `example_click`, with coarse labels only. Page URLs are scrubbed of payload bytes and tx hashes in `beforeSend`.
- The site lives at https://cosmwrap.joshuanatanielm.com (`PRODUCTION_URL` in `lib/site.ts`). `NEXT_PUBLIC_SITE_URL` overrides the origin used for metadata, canonical links, `sitemap.xml`, `robots.txt` and JSON-LD; without it, Vercel production uses the production URL, previews use their deployment URL, and local builds use localhost.
- Only production is indexed: Vercel preview deployments (`VERCEL_ENV=preview`) and any build with `NEXT_PUBLIC_NOINDEX=1` serve `noindex` and a disallow-all `robots.txt`.
- SEO files live in `app/`: `robots.ts`, `sitemap.ts` (home + example tx pages), `manifest.ts`, `icon.svg`, `apple-icon.png`, `favicon.ico`, `opengraph-image.tsx`, `twitter-image.tsx`. PNG app icons for the manifest are in `public/`. The home page publishes WebSite, WebApplication and FAQPage JSON-LD (`components/json-ld.tsx`, FAQ copy in `lib/faq.ts`).
- The MCP install snippet uses the placeholder package name `@interchain/mcp` (`lib/site.ts`).
