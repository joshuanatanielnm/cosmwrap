import type { JsonValue } from "@bufbuild/protobuf";
import { z } from "zod";
import { metaShape, type ToolDef } from "../guard.js";
import { chainArg, chainMeta, findMethod, loadSchema, parseJsonArg, resolveChain, runQuery, schemaInfoSchema } from "./common.js";

export const heightArg = z
  .union([z.number().int().nonnegative(), z.string().regex(/^\d+$/)])
  .optional()
  .describe("Block height to read at (historical state needs an archive node). Omit for the latest block.");

const input = z.object({
  chain: chainArg,
  method: z.string().min(1).describe('Full gRPC method path from list_query_services, e.g. "/cosmos.bank.v1beta1.Query/Balance".'),
  request: z
    .union([z.record(z.string(), z.unknown()), z.string()])
    .optional()
    .describe('Request message as JSON (object or JSON string) with proto field names; 64-bit ints and bytes as strings. Omit for an empty request. Paginate with {"pagination": {"limit": "20", "key": "<next_key>"}}.'),
  height: heightArg,
});

const output = z.object({
  ...metaShape,
  chain_id: z.string(),
  schema: schemaInfoSchema,
  method: z.string(),
  request_type: z.string(),
  response_type: z.string(),
  request: z.unknown().describe("The request as sent, normalised to proto JSON."),
  response: z.unknown().describe("Decoded response as proto JSON (field names as in the .proto)."),
  next_key: z.string().optional().describe("Pagination key for the next page, when the response has more."),
  unknown_field_count: z.number(),
});

export const query: ToolDef<typeof input, typeof output> = {
  name: "query",
  title: "Query chain state",
  description: [
    "Run any read-only gRPC query against a chain (via CometBFT abci_query) and return the decoded response as JSON, with the height and endpoint it was read from.",
    "Find method paths with list_query_services and request fields with describe_type. For an address's balances prefer get_balances (it also resolves IBC denoms). Large lists are paginated: pass pagination.limit and then next_key.",
    'Example input: {"chain": "osmosis", "method": "/cosmos.bank.v1beta1.Query/SupplyOf", "request": {"denom": "uosmo"}}',
  ].join("\n"),
  inputSchema: input,
  outputSchema: output,
  truncationHint: 'Request fewer items with {"pagination": {"limit": "10"}} and page with next_key.',
  async handler(args, ctx) {
    const resolved = await resolveChain(ctx, args.chain);
    const schema = await loadSchema(ctx, resolved);
    const method = findMethod(schema, resolved.chain, args.method);
    const request = parseJsonArg(args.request, "request");
    const r = await runQuery(ctx, resolved.chain, schema, method, request, args.height === undefined ? undefined : String(args.height));
    const path = `/${method.parent.typeName}/${method.name}`;
    const data: z.input<typeof output> = {
      ...chainMeta(resolved.chain),
      height: r.height,
      endpoint: r.endpoint,
      schema: schema.info,
      method: path,
      request_type: method.input.typeName,
      response_type: method.output.typeName,
      request: r.requestJson,
      response: r.json,
      unknown_field_count: r.unknownFieldCount,
    };
    const next = nextKey(r.json);
    if (next) data.next_key = next;
    return {
      data,
      summary: `${path} on ${resolved.chain.name} at height ${r.height}${next ? " (more pages: pass pagination.key = next_key)" : ""}.`,
    };
  },
};

export function nextKey(json: JsonValue): string | undefined {
  if (!json || typeof json !== "object" || Array.isArray(json)) return undefined;
  const p = json["pagination"];
  if (!p || typeof p !== "object" || Array.isArray(p)) return undefined;
  const k = p["next_key"];
  return typeof k === "string" && k ? k : undefined;
}
