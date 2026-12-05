import { LAUNCH_CHAINS } from "@interchain/chains";
import { decodeTx, txLink } from "@interchain/core";
import { normalizeHash, type TxResult } from "@interchain/transport";
import { z } from "zod";
import type { ResolvedChain } from "../chains.js";
import { ToolError, metaShape, type ToolContext, type ToolDef } from "../guard.js";
import {
  blockTimes,
  chainArg,
  chainMeta,
  compactEvents,
  eventSchema,
  jsonField,
  loadSchema,
  resolveChain,
  schemaInfoSchema,
} from "./common.js";

const input = z.object({
  hash: z.string().min(1).describe("Tx hash, 64 hex characters (0x prefix optional)."),
  chain: chainArg.optional().describe('Chain the tx is on, e.g. "osmosis". If omitted, Cosmos Hub, Osmosis and Neutron are searched.'),
  include_events: z.boolean().default(true).describe("Include the tx's ABCI events (transfers, contract events, ...). Default true."),
});

const output = z.object({
  ...metaShape,
  chain_id: z.string(),
  schema: schemaInfoSchema,
  hash: z.string(),
  time: z.string().optional().describe("Block time (RFC 3339) of the block that included the tx."),
  code: z.number().describe("0 = success; anything else is a failed tx (see codespace and raw_log)."),
  codespace: z.string(),
  success: z.boolean(),
  raw_log: z.string().optional().describe("Error log, present for failed txs."),
  gas_wanted: z.string(),
  gas_used: z.string(),
  message_types: z.array(z.string()),
  messages: z.array(z.unknown()).describe("Decoded messages, each with its @type; nested Anys and CosmWasm JSON payloads unpacked."),
  memo: z.string(),
  fee: z.unknown(),
  events: z.array(eventSchema).optional(),
  unknown_field_count: z.number().describe("Fields the descriptors did not know; 0 means a complete decode."),
  decoder_link: z.string().describe("Interchain Studio Decoder share link that re-decodes this tx in the browser."),
});

export const getTx: ToolDef<typeof input, typeof output> = {
  name: "get_tx",
  title: "Get a transaction",
  description: [
    "Fetch a transaction by hash and decode it: every message (with nested Any and CosmWasm payloads unpacked), memo, fee, result code, gas, block time and events, plus a Decoder share link for humans.",
    "Use it for \"what did this tx do?\" questions. To find txs by address or event use search_txs; for raw bytes without a hash use decode.",
    'Example input: {"chain": "osmosis", "hash": "8CDDC5017E903EA7C4165AC95037095FD0D0D3ACAE1B20592E0F0E8CCBA43DC9"}',
  ].join("\n"),
  inputSchema: input,
  outputSchema: output,
  truncationHint: "Pass include_events: false for a smaller answer, or open decoder_link for the full tx.",
  async handler(args, ctx) {
    const hash = normalizeHash(args.hash);
    if (!hash) throw new ToolError(`"${args.hash}" is not a tx hash (expected 64 hex characters). To decode raw tx bytes, use the decode tool.`);
    const { resolved, tx } = await findTx(ctx, hash, args.chain);
    const schema = await loadSchema(ctx, resolved);
    const decoded = await decodeTx(tx.txBytes, schema.registry);
    if (!decoded.ok) throw new ToolError(`Fetched the tx but could not decode it: ${decoded.error}`);
    const json = decoded.value.json;
    const times = await blockTimes(ctx, resolved.chain, [tx.height]);
    const messages = jsonField(json, "body", "messages");
    const memo = jsonField(json, "body", "memo");
    const data: z.input<typeof output> = {
      ...chainMeta(resolved.chain),
      height: tx.height,
      endpoint: tx.endpoint,
      schema: schema.info,
      hash: tx.hash,
      code: tx.code,
      codespace: tx.codespace,
      success: tx.code === 0,
      gas_wanted: tx.gasWanted,
      gas_used: tx.gasUsed,
      message_types: decoded.value.messageTypes,
      messages: Array.isArray(messages) ? messages : [],
      memo: typeof memo === "string" ? memo : "",
      fee: jsonField(json, "auth_info", "fee") ?? null,
      unknown_field_count: decoded.value.unknownFieldCount,
      decoder_link: txLink(resolved.chain.name, tx.hash, ctx.services.decoderUrl),
    };
    const time = times.get(tx.height);
    if (time) data.time = time;
    if (tx.code !== 0 && tx.log) data.raw_log = tx.log;
    if (args.include_events) data.events = compactEvents(tx.events);
    const status = tx.code === 0 ? "succeeded" : `FAILED (code ${tx.code}${tx.codespace ? `, ${tx.codespace}` : ""})`;
    return {
      data,
      summary: `Tx ${tx.hash} on ${resolved.chain.name} at height ${tx.height}${time ? ` (${time})` : ""} ${status}: ${summarizeTypes(decoded.value.messageTypes)}. Decoder: ${data.decoder_link}`,
    };
  },
};

export function summarizeTypes(types: string[]): string {
  if (!types.length) return "no messages";
  const short = types.map((t) => t.split(".").pop() ?? t);
  return short.length > 4 ? `${short.slice(0, 4).join(", ")} and ${short.length - 4} more` : short.join(", ");
}

async function findTx(ctx: ToolContext, hash: string, chainInput?: string): Promise<{ resolved: ResolvedChain; tx: TxResult }> {
  if (chainInput) {
    const resolved = await resolveChain(ctx, chainInput);
    const r = await ctx.services.client(resolved.chain).getTx(hash, { signal: ctx.signal });
    if (r.ok) return { resolved, tx: r.value };
    if (r.error.code === "not_found") {
      throw new ToolError(`Tx ${hash} not found on ${resolved.chain.name}. Check the hash and the chain (omit chain to search the launch chains); public nodes may have pruned very old txs.`);
    }
    throw new ToolError(`Could not fetch tx ${hash} from ${resolved.chain.name} (${r.error.code}: ${r.error.message}). Retry, or check the chain with chain_info.`);
  }
  const candidates = [LAUNCH_CHAINS.cosmoshub, LAUNCH_CHAINS.osmosis, LAUNCH_CHAINS.neutron];
  const results = await Promise.all(candidates.map((c) => ctx.services.client(c).getTx(hash, { signal: ctx.signal })));
  for (const [i, r] of results.entries()) {
    const chain = candidates[i];
    if (r.ok && chain) return { resolved: { chain, launch: true }, tx: r.value };
  }
  const errors = results.map((r, i) => (r.ok ? "" : `${candidates[i]?.name}: ${r.error.code === "not_found" ? "not found" : r.error.message}`));
  throw new ToolError(`Tx ${hash} was not found on ${candidates.map((c) => c.name).join(", ")} (${errors.join("; ")}). Pass \`chain\` if it is on another chain.`);
}

