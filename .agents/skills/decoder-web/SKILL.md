---
name: decoder-web
description: Building the Decoder web app in apps/web (Next.js 16 App Router) - paste flow, share-link routes, OG image route, analytics events, Vercel deploy constraints. Use for any route, data flow, or app-level feature in the web app; pair with ui-design for visuals.
---

# Decoder web app

One page, one text box: paste anything, see it decoded in under a second, copy a link. No accounts, no saved history, no database.

## Before writing Next code
Next.js 16 has breaking changes vs training data. Read the matching guide in `node_modules/next/dist/docs/` (App Router, metadata/OG images, route handlers, caching) before you write it.

## Where logic runs
- Decoding runs **in the browser** with `@interchain/core` (fast, private, no server cost). Pages that only need decoded output are client components fed by a small hook (`useDecode`).
- Server only for: OG images, the gRPC reflection proxy for non-snapshot chains, and tx-hash share pages that need metadata for unfurls.
- Never send pasted bytes to analytics or logs.

## Routes
- `/` paste page with chain picker and examples.
- `/[chain]/tx/[hash]` tx share link: fetch and decode on open; server-render metadata for unfurl.
- `/d?c=<chain>&b=<base64url>[&t=<type>]` payload share link; re-decodes on open.
- Fragment links `#b=…` for payloads over ~6KB (no OG image, never hits the server).
- OG image route per share link: chain, message types, fee, brand mark.
- Validate all params with zod; unknown chain -> friendly error with chain picker.

## Analytics
Cookie-free (Vercel Web Analytics or Plausible custom events). Events: `decode` (chain, detected type, success/unknown-count bucket), `share_click`, `link_open`, `example_click`. These feed the keep/drop bar (200+ shared links opened or 50+ weekly returning users).

## Cross-link with MCP
Show an "Ask your agent" panel with the MCP install snippet. MCP `decode`/`get_tx` return Decoder links, so URL formats are a public contract: don't change them without redirects.

## Performance budget
First decode visible < 1s on a cold load for snapshot chains. Lazy-load descriptor snapshots per chain; keep the initial JS small.
