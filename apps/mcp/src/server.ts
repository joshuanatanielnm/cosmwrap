import { McpServer } from "@modelcontextprotocol/server";
import type { z } from "zod";
import pkg from "../package.json" with { type: "json" };
import { runTool, type ToolDef } from "./guard.js";
import type { Services } from "./services.js";
import { TOOLS } from "./tools/index.js";

export const SERVER_NAME = "interchain-mcp";
export const SERVER_VERSION: string = pkg.version;

export const INSTRUCTIONS = [
  "Read-only Cosmos tools (Interchain Studio). Nothing here can sign, send or broadcast: there are no keys.",
  "Chains: pass a chain-registry name or chain ID (\"osmosis\", \"osmosis-1\"); Cosmos Hub, Osmosis and Neutron have the best support, any registry mainnet works best-effort, list_chains finds names.",
  "Typical flows: get_tx for a hash; search_txs (address or event query) then get_tx; get_balances for holdings; list_query_services -> describe_type -> query for any other chain state; decode for raw protobuf bytes.",
  "Every answer carries chain, height and endpoint; cite them. get_tx and decode return a Decoder link the user can open.",
].join("\n");

function register(server: McpServer, def: ToolDef<z.ZodObject, z.ZodObject>, services: Services) {
  server.registerTool(
    def.name,
    {
      title: def.title,
      description: def.description,
      inputSchema: def.inputSchema,
      outputSchema: def.outputSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    (args) => runTool(def, args, services),
  );
}

/** A fresh McpServer with the nine tools, sharing `services` (caches, rate limit). */
export function createMcpServer(services: Services): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, title: "Interchain Studio (Cosmos, read-only)", version: SERVER_VERSION },
    { instructions: INSTRUCTIONS },
  );
  for (const def of TOOLS) register(server, def as unknown as ToolDef<z.ZodObject, z.ZodObject>, services);
  return server;
}
