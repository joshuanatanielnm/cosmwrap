---
name: release-launch
description: Shipping Interchain Studio - Changesets versioning, npm publish, Vercel deploy, MCP registry listing, launch-day checklist and keep/drop metrics. Use when preparing a release, deploying, publishing packages, or running a launch.
---

# Release and launch

## Versioning (Changesets)
- Any change to a publishable package (`packages/*`, `apps/mcp`) needs `pnpm changeset` with a user-facing summary. `apps/web` is private and not versioned.
- Pre-1.0: breaking changes bump minor. Release via the Changesets GitHub Action (version PR -> publish).
- npm scope/name are placeholders (`@interchain/*`) until Joshua confirms; check availability before first publish.

## Pre-release checklist
- `pnpm build && pnpm typecheck && pnpm lint && pnpm test` green on CI.
- Golden decode tests pass for all launch chains; decode success rate target 95%+.
- Descriptor snapshots refreshed and keyed to current app versions.
- `npx` install of the packed MCP tarball works in a clean dir (`pnpm pack`).
- README: what it is, 30-second GIF/video, install snippets, read-only promise, license.

## Deploy (Vercel)
- apps/web on Vercel with Turborepo remote cache; preview deploy per PR, production from `main`.
- Check the production build locally first (`pnpm --filter web build`).
- After deploy: open a tx share link and a payload link, confirm the OG image unfurls (use an unfurl debugger), confirm analytics events arrive.

## Launch
- Decoder launch: X thread with recording, Cosmos dev channels where allowed, Cosmos forum tooling post, awesome-cosmos PR, answer collected "what is this tx" questions with links.
- MCP launch: demo clip, official MCP registry + directories, AI-agent/MCP communities as well as Cosmos ones.
- Ask Joshua before posting anything publicly or publishing to npm; drafts are fine.

## Measure
Keep bar: 200+ shared links opened or 50+ weekly returning users within a month of each launch. MCP: npm weekly downloads and hosted client sessions (bars are assumptions). Write the keep/drop call down with the numbers.

## Never
Never publish from a dirty tree, skip failing tests, or force-push `main`.
