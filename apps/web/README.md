# Decoder web app

Next.js 16 app for the Interchain Studio Decoder. Decoding runs in the browser with `@interchain/core`; the server only renders share-link metadata and OG images.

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
- `NEXT_PUBLIC_SITE_URL` sets the absolute origin for metadata. It falls back to the Vercel production URL, then localhost. The domain is a placeholder until JOS-5 is settled.
- The MCP install snippet uses the placeholder package name `@interchain/mcp` (`lib/site.ts`).
