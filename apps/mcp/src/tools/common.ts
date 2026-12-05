// Helpers shared by the tools. Protocol and chain logic lives in @interchain/*;
// this file only adapts it to tool inputs and messages.
import { fromJson, toBinary, toJson, type DescMethod, type JsonValue } from "@bufbuild/protobuf";
import type { ChainInfo } from "@interchain/chains";
import { decodeQueryResponse, listQueryMethods, resolveMethod } from "@interchain/core";
import { rpcGet, type TransportError, type TxEvent } from "@interchain/transport";
import { z } from "zod";
import type { ResolvedChain } from "../chains.js";
import { ToolError, type ToolContext } from "../guard.js";
import type { Schema } from "../services.js";

export const chainArg = z
  .string()
  .min(1)
  .describe('Chain-registry name or chain ID, e.g. "osmosis" or "osmosis-1". "devnet" is the local devnet.');

export const schemaInfoSchema = z
  .object({
    source: z.enum(["snapshot", "reflection", "fallback"]),
    app_version: z.string(),
    exact_version: z.boolean(),
    note: z.string().optional(),
  })
  .describe("Where the protobuf descriptors used for this answer came from.");

export async function resolveChain(ctx: ToolContext, input: string): Promise<ResolvedChain> {
  const r = await ctx.services.directory.resolve(input);
  if (!r.ok) throw new ToolError(r.error);
  return r.value;
}

export async function loadSchema(ctx: ToolContext, resolved: ResolvedChain): Promise<Schema> {
  const r = await ctx.services.schema(resolved.chain, { launch: resolved.launch });
  if (!r.ok) throw new ToolError(r.error);
  return r.value;
}

/** height/endpoint for answers that only needed descriptors. */
export function schemaMeta(schema: Schema): { height: string | null; endpoint: string } {
  return schema.app
    ? { height: schema.app.height, endpoint: schema.app.endpoint }
    : { height: null, endpoint: `bundled-snapshot:${schema.info.app_version}` };
}

/** Accepts `/pkg.Service/Method` or `pkg.Service/Method`. */
export function normalizeMethodPath(path: string): string {
  const p = path.trim();
  return p.startsWith("/") ? p : `/${p}`;
}

/** Accepts `pkg.Msg`, a type URL `/pkg.Msg` or `type.googleapis.com/pkg.Msg`. */
export function normalizeTypeName(name: string): string {
  return name.trim().replace(/^.*\//, "");
}

export function findMethod(schema: Schema, chain: ChainInfo, path: string): DescMethod {
  const normalized = normalizeMethodPath(path);
  const m = resolveMethod(schema.registry, normalized);
  if (m && m.methodKind === "unary") return m;
  const name = normalized.split("/").pop()?.toLowerCase() ?? "";
  const similar = listQueryMethods(schema.registry)
    .map((x) => x.path)
    .filter((p) => name && p.toLowerCase().endsWith(`/${name}`))
    .slice(0, 5);
  throw new ToolError(
    `Unknown query method ${normalized} on ${chain.name}. Call list_query_services first to see the available paths (format "/package.Query/Method").${similar.length ? ` Similar: ${similar.join(", ")}` : ""}`,
  );
}

export function parseJsonArg(value: unknown, what: string): unknown {
  if (typeof value !== "string") return value;
  const t = value.trim();
  if (!t) return {};
  try {
    return JSON.parse(t) as unknown;
  } catch (e) {
    throw new ToolError(`${what} is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export interface QueryAnswer {
  json: JsonValue;
  requestJson: JsonValue;
  height: string;
  endpoint: string;
  unknownFieldCount: number;
}

/** Encode a JSON request for a query method, run it over abci_query and decode the answer. */
export async function runQuery(
  ctx: ToolContext,
  chain: ChainInfo,
  schema: Schema,
  method: DescMethod,
  request: unknown,
  height?: string,
): Promise<QueryAnswer> {
  const path = `/${method.parent.typeName}/${method.name}`;
  let bytes: Uint8Array;
  let requestJson: JsonValue;
  try {
    const msg = fromJson(method.input, (request ?? {}) as JsonValue, { registry: schema.registry });
    bytes = toBinary(method.input, msg);
    requestJson = toJson(method.input, msg, { registry: schema.registry, useProtoFieldName: true });
  } catch (e) {
    throw new ToolError(
      `Request does not match ${method.input.typeName}: ${e instanceof Error ? e.message : String(e)}. Call describe_type with "${path}" to see the request fields and a JSON template (64-bit integers are strings, bytes are base64).`,
    );
  }
  const r = await ctx.services.client(chain).abciQuery(path, bytes, {
    signal: ctx.signal,
    ...(height ? { height } : {}),
  });
  if (!r.ok) throw new ToolError(queryErrorMessage(r.error, path, chain));
  const decoded = decodeQueryResponse(schema.registry, path, r.value.value);
  if (!decoded.ok) throw new ToolError(`${decoded.error}. The chain may run a different version of this module than the descriptors (${schema.info.app_version}).`);
  return {
    json: decoded.value.json,
    requestJson,
    height: r.value.height,
    endpoint: r.value.endpoint,
    unknownFieldCount: decoded.value.unknownFieldCount,
  };
}

export function queryErrorMessage(e: TransportError, path: string, chain: ChainInfo): string {
  if (e.code === "abci_error") {
    if (/unknown query path|unknown request/i.test(e.message)) {
      return `${chain.name} does not serve ${path} over ABCI query (${e.message}). Some modules only answer over gRPC; try another method from list_query_services.`;
    }
    return `${chain.name} rejected ${path}: ${e.message}${e.codespace ? ` (codespace ${e.codespace}, code ${e.abciCode})` : ""}. Check the request values (addresses, IDs, denoms) and try again.`;
  }
  return `Could not reach ${chain.name} (${e.code}: ${e.message}). Retry, or call chain_info to check its endpoints.`;
}

export function chainMeta(chain: ChainInfo) {
  return { chain: chain.name, chain_id: chain.chainId };
}

/** Block times by height via CometBFT `header` (best effort: missing on failure). */
export async function blockTimes(ctx: ToolContext, chain: ChainInfo, heights: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const pool = ctx.services.client(chain).rpcPool;
  await Promise.all(
    [...new Set(heights)].map(async (h) => {
      const r = await pool.run((url) =>
        rpcGet(url, "header", { height: { raw: h } }, { fetch: ctx.services.fetch, timeoutMs: ctx.services.requestTimeoutMs, signal: ctx.signal }),
      );
      const time = r.ok ? (r.value as { header?: { time?: string } } | undefined)?.header?.time : undefined;
      if (time) out.set(h, time);
    }),
  );
  return out;
}

export const eventSchema = z.object({
  type: z.string(),
  attributes: z.array(z.object({ key: z.string(), value: z.string() })),
});

export function compactEvents(events: TxEvent[]): z.input<typeof eventSchema>[] {
  return events.map((e) => ({ type: e.type, attributes: e.attributes.map((a) => ({ key: a.key, value: a.value })) }));
}

/** Pull a field out of decoded proto JSON without trusting its shape. */
export function jsonField(json: JsonValue | undefined, ...path: string[]): JsonValue | undefined {
  let cur: JsonValue | undefined = json;
  for (const k of path) {
    if (!cur || typeof cur !== "object" || Array.isArray(cur)) return undefined;
    cur = cur[k];
  }
  return cur;
}
