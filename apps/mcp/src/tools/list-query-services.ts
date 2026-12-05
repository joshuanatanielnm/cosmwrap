import { listQueryMethods } from "@interchain/core";
import { z } from "zod";
import { ToolError, metaShape, type ToolDef } from "../guard.js";
import { chainArg, chainMeta, loadSchema, resolveChain, schemaInfoSchema, schemaMeta } from "./common.js";

const input = z.object({
  chain: chainArg,
  module: z
    .string()
    .optional()
    .describe('Case-insensitive filter on the service path, e.g. "bank", "wasm", "osmosis.poolmanager" or "cosmos.staking.v1beta1".'),
});

const output = z.object({
  ...metaShape,
  chain_id: z.string(),
  schema: schemaInfoSchema,
  service_count: z.number(),
  method_count: z.number(),
  services: z.array(
    z.object({
      service: z.string(),
      methods: z.array(
        z.object({
          path: z.string().describe("Pass as `method` to the query tool."),
          request_type: z.string(),
          response_type: z.string(),
        }),
      ),
    }),
  ),
});

export const listQueryServices: ToolDef<typeof input, typeof output> = {
  name: "list_query_services",
  title: "List query methods",
  description: [
    "List the gRPC query methods a chain exposes (from its protobuf descriptors), grouped by service, with request and response types.",
    "Call this before `query` to find the exact method path; then `describe_type` on a path shows the request fields. Without `module` the list can be long; filter by module name.",
    'Example input: {"chain": "neutron", "module": "wasm"}',
  ].join("\n"),
  inputSchema: input,
  outputSchema: output,
  truncationHint: "Pass a narrower `module` filter, e.g. \"cosmos.bank\".",
  async handler(args, ctx) {
    const resolved = await resolveChain(ctx, args.chain);
    const schema = await loadSchema(ctx, resolved);
    const filter = args.module?.trim().toLowerCase();
    const all = listQueryMethods(schema.registry);
    const methods = filter ? all.filter((m) => m.path.toLowerCase().includes(filter)) : all;
    if (!methods.length) {
      const modules = [...new Set(all.map((m) => m.path.slice(1).split(".").slice(0, 2).join(".")))].sort();
      throw new ToolError(`No query services on ${resolved.chain.name} match "${args.module}". Available module prefixes: ${modules.join(", ")}.`);
    }
    const byService = new Map<string, { path: string; request_type: string; response_type: string }[]>();
    for (const { path, method } of methods) {
      const list = byService.get(method.parent.typeName) ?? [];
      list.push({ path, request_type: method.input.typeName, response_type: method.output.typeName });
      byService.set(method.parent.typeName, list);
    }
    const services = [...byService].map(([service, ms]) => ({ service, methods: ms }));
    return {
      data: {
        ...chainMeta(resolved.chain),
        ...schemaMeta(schema),
        schema: schema.info,
        service_count: services.length,
        method_count: methods.length,
        services,
      },
      summary: `${methods.length} query method(s) in ${services.length} service(s) on ${resolved.chain.name}${filter ? ` matching "${args.module}"` : ""}. Call query with a path; describe_type on a path shows its request fields.`,
    };
  },
};
