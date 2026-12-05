// Library entry, for embedding the server (e.g. a hosted function). The CLI
// (`interchain-mcp`) is the main way to run it. Types here are self-contained:
// the @interchain/* workspace packages are bundled, not dependencies.
import type { Server } from "node:http";
import type { McpServer } from "@modelcontextprotocol/server";
import { startHttpServer, type HttpOptions } from "./http.js";
import { createMcpServer } from "./server.js";
import { Services } from "./services.js";
import { TOOLS } from "./tools/index.js";

export { INSTRUCTIONS, SERVER_NAME, SERVER_VERSION } from "./server.js";
export { MAX_RESPONSE_BYTES, TOOL_TIMEOUT_MS } from "./services.js";
export type { HttpOptions };

export interface InterchainMcpOptions {
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  /** Base URL for Decoder share links (default: env INTERCHAIN_DECODER_URL, else the public Decoder). */
  decoderUrl?: string;
  /** Response size cap in bytes (default 100 000). */
  maxResponseBytes?: number;
  /** Calls per chain per minute across all sessions (off by default). */
  rateLimitPerMinute?: number;
  /** Log sink (default: stderr). */
  log?: (message: string) => void;
}

export interface InterchainMcp {
  /** A fresh McpServer with the nine read-only tools. Caches are shared between servers. */
  createServer(): McpServer;
  /** Serve Streamable HTTP (stateless) at `path` (default /mcp). */
  startHttp(opts: HttpOptions): Promise<Server>;
}

export function createInterchainMcp(opts: InterchainMcpOptions = {}): InterchainMcp {
  const services = new Services(opts);
  return {
    createServer: () => createMcpServer(services),
    startHttp: (o) => startHttpServer(services, o),
  };
}

/** Tool names: a stable public API. */
export const TOOL_NAMES: readonly string[] = TOOLS.map((t) => t.name);
