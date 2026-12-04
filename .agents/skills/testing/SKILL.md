---
name: testing
description: Testing strategy for Interchain Studio with Vitest - golden-file decode tests from real txs, recorded RPC fixtures, MCP tool tests, and web checks. Use when writing or fixing tests, adding fixtures, or before declaring any change done.
---

# Testing

Runner: **Vitest** in every package (`vitest.workspace` / projects at root). Test files sit next to code as `*.test.ts`. Live network tests are `*.live.test.ts` and excluded by default (`pnpm test:live` to run).

## Golden-file decode tests (the core safety net)
- Fixtures: `packages/core/test/fixtures/<chain>/<name>.{bin|b64}` with an expected `<name>.golden.json` next to it.
- Week-1 bar from the plan: **20 real txs per launch chain decode with zero unknown fields.** Cover bank send, IBC transfer, authz exec with nested Any, gov proposal, wasm execute (Neutron), Osmosis swap/pool msgs, multi-msg txs, and a failed tx.
- A recording script (`tools/snapshot` or `scripts/record-fixture.ts <chain> <txhash>`) fetches the tx and writes the fixture; fixtures are committed so tests run offline.
- Update goldens only deliberately: `UPDATE_GOLDEN=1 pnpm test` and review the diff. Never regenerate goldens to make a failing test pass without understanding why it changed.
- Assert both the JSON output and `unknownFieldCount === 0`.

## Other unit tests
- Input sniffing: base64 vs base64url vs hex vs tx hash vs JSON, with whitespace/0x prefixes.
- Type detection: known payloads pick the right winner; random bytes yield low confidence or wire fallback.
- Wire fallback: hand-built bytes produce the expected field/wire-type tree.
- Transport/chains: mock `fetch` with recorded JSON-RPC responses; test failover, timeouts, 429 handling.
- Share links: encode -> decode round-trip, size limit switches to fragment link.

## MCP tests
- Call each tool handler directly with fixtures (no transport). Check output schema, size caps, timeouts, and that every response includes chain, height and endpoint.
- Before a release, smoke-test with the MCP Inspector and in Claude Code / Claude Desktop / Cursor using a short prompt script.

## Web
- Component logic tested with Vitest + Testing Library where useful; keep it light.
- For visual changes, run the app and check it in a browser (light/dark, mobile). Playwright e2e for the golden path only: paste example -> tree renders -> share link reopens the same decode.

## Rules
- Tests must be deterministic and offline by default.
- When a test fails, re-run only that file while fixing (`pnpm vitest run path`), then the package suite once at the end.
- A bug fix comes with a test that failed before the fix.
