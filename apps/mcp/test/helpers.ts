import { readFileSync } from "node:fs";
import type { FetchLike } from "@interchain/chains";
import type { CallToolResult } from "@modelcontextprotocol/server";
import type { z } from "zod";
import { runTool, type ToolDef } from "../src/guard.js";
import { Services, type ServicesOptions } from "../src/services.js";
import { TOOLS } from "../src/tools/index.js";
import { replayFetch, type Fixture } from "./replay.js";

export function loadFixture(name: string): Fixture {
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8")) as Fixture;
}

/** Services replaying a recorded scenario (or fully offline without one). */
export function servicesFor(fixture?: string, opts: ServicesOptions = {}): Services {
  const fx = fixture ? loadFixture(fixture) : undefined;
  const now = fx ? Date.parse(fx.recordedAt) : Date.parse("2026-12-05T00:00:00Z");
  return new Services({ fetch: replayFetch(fx), reflection: false, log: () => {}, now: () => now, ...opts });
}

export const offlineFetch: FetchLike = async (url) => {
  throw new TypeError(`offline test: ${url}`);
};

export function tool(name: string): ToolDef<z.ZodObject, z.ZodObject> {
  const def = TOOLS.find((t) => t.name === name);
  if (!def) throw new Error(`no tool ${name}`);
  return def as unknown as ToolDef<z.ZodObject, z.ZodObject>;
}

export interface Called {
  result: CallToolResult;
  text: string;
  data: Record<string, unknown>;
}

/**
 * Call a tool handler the way the SDK would: parse input with the tool's
 * input schema, run it through the guard, and check successful output
 * against the tool's output schema.
 */
export async function call(services: Services, name: string, input: Record<string, unknown>): Promise<Called> {
  const def = tool(name);
  const result = await runTool(def, def.inputSchema.parse(input), services);
  const text = (result.content[0] as { type: "text"; text: string }).text;
  const data = (result.structuredContent ?? {}) as Record<string, unknown>;
  if (!result.isError) {
    const parsed = def.outputSchema.safeParse(result.structuredContent);
    if (!parsed.success) throw new Error(`${name} output does not match its schema: ${parsed.error.message}`);
  }
  return { result, text, data };
}

/** Every successful response says where it came from. */
export function expectMeta(data: Record<string, unknown>) {
  if (typeof data["chain"] !== "string" || !data["chain"]) throw new Error("missing chain");
  if (!("height" in data)) throw new Error("missing height");
  if (typeof data["endpoint"] !== "string" || !data["endpoint"]) throw new Error("missing endpoint");
}
