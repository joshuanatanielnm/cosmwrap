#!/usr/bin/env node
// interchain-mcp: stdio by default (for `npx @interchain/mcp`), --http for Streamable HTTP.
// stdout carries only MCP protocol messages; every log line goes to stderr.
import { parseArgs } from "node:util";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { startHttpServer } from "./http.js";
import { createMcpServer, SERVER_VERSION } from "./server.js";
import { Services } from "./services.js";

const USAGE = `interchain-mcp ${SERVER_VERSION}: read-only Cosmos MCP server

Usage:
  interchain-mcp                      stdio transport (default; what MCP clients launch)
  interchain-mcp --http [--port 3333] [--host 127.0.0.1]
                                      Streamable HTTP transport (stateless) at /mcp

Options:
  --http             serve Streamable HTTP instead of stdio
  --port <n>         HTTP port (default: $PORT or 3333)
  --host <addr>      HTTP bind address (default 127.0.0.1; use 0.0.0.0 when hosting)
  --rate-limit <n>   HTTP only: calls per chain per minute (default 120, 0 = off)
  -h, --help         show this help
  -v, --version      print the version

Environment:
  INTERCHAIN_DECODER_URL          base URL for Decoder share links
  INTERCHAIN_MAX_RESPONSE_BYTES   response size cap (default 100000)
  INTERCHAIN_SNAPSHOT_DIR         descriptor snapshot directory override
`;

const { values } = parseArgs({
  options: {
    http: { type: "boolean", default: false },
    port: { type: "string" },
    host: { type: "string", default: "127.0.0.1" },
    "rate-limit": { type: "string", default: "120" },
    help: { type: "boolean", short: "h", default: false },
    version: { type: "boolean", short: "v", default: false },
  },
  strict: true,
});

if (values.help) {
  process.stderr.write(USAGE);
  process.exit(0);
}
if (values.version) {
  process.stderr.write(`${SERVER_VERSION}\n`);
  process.exit(0);
}

const maxBytes = Number(process.env["INTERCHAIN_MAX_RESPONSE_BYTES"]);
const base = Number.isFinite(maxBytes) && maxBytes > 0 ? { maxResponseBytes: maxBytes } : {};

if (values.http) {
  const port = Number(values.port ?? process.env["PORT"] ?? 3333);
  const rateLimit = Number(values["rate-limit"]);
  const services = new Services({ ...base, ...(rateLimit > 0 ? { rateLimitPerMinute: rateLimit } : {}) });
  const server = await startHttpServer(services, { port, host: values.host });
  services.log(`Streamable HTTP on http://${values.host}:${port}/mcp (stateless, read-only${rateLimit > 0 ? `, ${rateLimit} calls/chain/min` : ""})`);
  const stop = () => server.close(() => process.exit(0));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
} else {
  const services = new Services(base);
  serveStdio(() => createMcpServer(services), { onerror: (e) => services.log(`stdio: ${e.message}`) });
  services.log(`stdio server ${SERVER_VERSION} ready (read-only)`);
}
