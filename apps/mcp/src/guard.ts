// Every tool runs through here: rate limit, deadline, size cap, and errors
// turned into `isError` tool results instead of exceptions.
import type { CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";
import { capJson } from "./cap.js";
import type { Services } from "./services.js";

/** An expected failure with a message written for the model ("call X first"). */
export class ToolError extends Error {
  override readonly name = "ToolError";
}

export interface ToolContext {
  services: Services;
  /** Aborted when the tool deadline passes. Pass it to network calls. */
  signal: AbortSignal;
}

export interface ToolSuccess<O> {
  data: O;
  /** One line for the text content, before the JSON. */
  summary: string;
}

export interface ToolDef<I extends z.ZodType, O extends z.ZodObject> {
  name: string;
  title: string;
  description: string;
  inputSchema: I;
  outputSchema: O;
  /** Shown with the truncation note when the response is cut to size. */
  truncationHint?: string;
  handler: (input: z.output<I>, ctx: ToolContext) => Promise<ToolSuccess<z.input<O>>>;
}

export const truncationSchema = z
  .object({
    original_bytes: z.number(),
    max_bytes: z.number(),
    cuts: z.array(z.object({ path: z.string(), kept: z.number(), total: z.number(), unit: z.enum(["items", "chars"]) })),
    note: z.string(),
  })
  .describe("Present when the response was cut to fit the size cap.");

/** Fields every response carries. `height` is null when nothing was read from the chain. */
export const metaShape = {
  chain: z.string().describe("Chain-registry name the answer is for."),
  height: z.string().nullable().describe("Block height the data was read at, when the chain was queried."),
  endpoint: z.string().describe("RPC endpoint (or source) that answered."),
  truncated: truncationSchema.optional(),
};

export function errorResult(message: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: message }] };
}

/** Run a tool handler with every guardrail and return an MCP tool result. Never throws. */
export async function runTool<I extends z.ZodType, O extends z.ZodObject>(
  def: ToolDef<I, O>,
  input: z.output<I>,
  services: Services,
): Promise<CallToolResult> {
  const started = services.now();
  const rl = services.rateLimiter?.take(rateKey(input));
  if (rl && !rl.ok) {
    return errorResult(
      `Rate limit reached for this chain on the hosted server (${services.rateLimiter?.limit} calls per minute). Retry in ${Math.ceil(rl.retryAfterMs / 1000)}s, or run the server locally with \`npx @interchain/mcp\` for no limit.`,
    );
  }
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ctrl.abort(new Error("deadline"));
      reject(
        new ToolError(
          `${def.name} timed out after ${services.toolTimeoutMs / 1000}s. The chain's RPC endpoints may be slow or down; retry, or check them with chain_info. For a chain without bundled descriptors the first call loads them live and may need a retry.`,
        ),
      );
    }, services.toolTimeoutMs);
  });
  try {
    const out = await Promise.race([def.handler(input, { services, signal: ctrl.signal }), deadline]);
    const capped = capJson(out.data as Record<string, unknown>, services.maxResponseBytes);
    let structured = capped.value;
    let summary = out.summary;
    if (capped.cuts.length) {
      const what = capped.cuts
        .map((c) => `${c.path}: kept ${c.kept} of ${c.total} ${c.unit}`)
        .join("; ");
      const note = `Response was ${capped.originalBytes} bytes, over the ${services.maxResponseBytes}-byte cap, and was truncated (${what}).${def.truncationHint ? ` ${def.truncationHint}` : ""}`;
      structured = { ...structured, truncated: { original_bytes: capped.originalBytes, max_bytes: services.maxResponseBytes, cuts: capped.cuts, note } };
      summary = `${summary}\nNote: ${note}`;
    }
    services.log(`${def.name} ok ${services.now() - started}ms`);
    return {
      content: [{ type: "text", text: `${summary}\n${JSON.stringify(structured)}` }],
      structuredContent: structured,
    };
  } catch (e) {
    if (e instanceof ToolError) {
      services.log(`${def.name} error ${services.now() - started}ms`);
      return errorResult(e.message);
    }
    const msg = e instanceof Error ? e.message : String(e);
    services.log(`${def.name} failed ${services.now() - started}ms: ${msg}`);
    return errorResult(`${def.name} failed unexpectedly: ${msg}. This is a bug in the server; try a different input or report it.`);
  } finally {
    clearTimeout(timer);
  }
}

function rateKey(input: unknown): string {
  const chain = input && typeof input === "object" ? (input as { chain?: unknown }).chain : undefined;
  return typeof chain === "string" && chain ? chain.trim().toLowerCase() : "_registry";
}
