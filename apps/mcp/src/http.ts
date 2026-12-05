// Streamable HTTP transport: stateless, one McpServer per request, shared
// Services (caches + per-chain rate limit). Suitable for hosting later.
import { createServer, type Server } from "node:http";
import { localhostHostValidation, toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { createMcpServer, SERVER_NAME, SERVER_VERSION } from "./server.js";
import type { Services } from "./services.js";

export interface HttpOptions {
  port: number;
  host: string;
  /** URL path the MCP endpoint is served on. Default /mcp. */
  path?: string;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function startHttpServer(services: Services, opts: HttpOptions): Promise<Server> {
  const path = opts.path ?? "/mcp";
  const handler = createMcpHandler(() => createMcpServer(services), {
    onerror: (e) => services.log(`http: ${e.message}`),
  });
  const mcp = toNodeHandler(handler, { onerror: (e) => services.log(`http adapter: ${e.message}`) });
  // DNS-rebinding guard when bound to loopback; hosted deployments sit behind their own proxy.
  const validateHost = LOCAL_HOSTS.has(opts.host) ? localhostHostValidation() : undefined;

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("access-control-allow-headers", "content-type, accept, mcp-session-id, mcp-protocol-version, last-event-id");
    res.setHeader("access-control-expose-headers", "mcp-session-id, mcp-protocol-version");
    if (req.method === "OPTIONS") {
      res.writeHead(204).end();
      return;
    }
    if (url.pathname === "/healthz" || (url.pathname === "/" && req.method === "GET")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ name: SERVER_NAME, version: SERVER_VERSION, mcp: path, readOnly: true }));
      return;
    }
    if (url.pathname !== path) {
      res.writeHead(404, { "content-type": "application/json" }).end(JSON.stringify({ error: `MCP endpoint is ${path}` }));
      return;
    }
    if (validateHost && !validateHost(req, res)) return;
    mcp(req as Parameters<typeof mcp>[0], res).catch((e: unknown) => {
      services.log(`http: ${e instanceof Error ? e.message : String(e)}`);
      if (!res.headersSent) res.writeHead(500).end();
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port, opts.host, () => {
      server.off("error", reject);
      resolve(server);
    });
  });
}
