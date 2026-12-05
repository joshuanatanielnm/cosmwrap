import { decodeTx, txLink } from "@interchain/core";
import { z } from "zod";
import { ToolError, metaShape, type ToolDef } from "../guard.js";
import { blockTimes, chainArg, chainMeta, jsonField, loadSchema, resolveChain } from "./common.js";
import { summarizeTypes } from "./get-tx.js";

export const MAX_SEARCH_LIMIT = 20;
export const BECH32 = /^[a-z][a-z0-9]*1[02-9ac-hj-np-z]{6,}$/;

const input = z.object({
  chain: chainArg,
  query: z
    .string()
    .optional()
    .describe(
      "CometBFT event query, e.g. \"message.sender='osmo1...'\", \"transfer.recipient='cosmos1...'\", \"wasm._contract_address='neutron1...'\" or \"tx.height=123\". Join conditions with AND; quote values with single quotes.",
    ),
  address: z
    .string()
    .optional()
    .describe("Shortcut: txs this address signed (adds message.sender='<address>' to the query)."),
  limit: z.number().int().min(1).max(MAX_SEARCH_LIMIT).default(10).describe(`Txs per page, at most ${MAX_SEARCH_LIMIT} (default 10).`),
  page: z.number().int().min(1).default(1).describe("1-based page number."),
  order: z.enum(["desc", "asc"]).default("desc").describe("desc = newest first (default)."),
});

const output = z.object({
  ...metaShape,
  chain_id: z.string(),
  query: z.string(),
  page: z.number(),
  limit: z.number(),
  total_count: z.number().describe("All txs matching the query, across pages."),
  next_page: z.number().optional().describe("Pass as `page` for more results."),
  txs: z.array(
    z.object({
      hash: z.string(),
      height: z.string(),
      time: z.string().optional(),
      code: z.number(),
      success: z.boolean(),
      message_types: z.array(z.string()),
      memo: z.string().optional(),
      gas_used: z.string(),
      decoder_link: z.string(),
    }),
  ),
});

export const searchTxs: ToolDef<typeof input, typeof output> = {
  name: "search_txs",
  title: "Search transactions",
  description: [
    `Search a chain's transactions by event query (CometBFT tx_search) and list matches with hash, height, block time, success, message types and a Decoder link. At most ${MAX_SEARCH_LIMIT} per page; use page for more.`,
    "Use it for \"what did this address do?\" (pass `address`) or to find txs touching a contract, denom or height. Then call get_tx on a hash for the full decoded tx. Public nodes may prune old txs or disable some indexes.",
    'Example input: {"chain": "osmosis", "address": "osmo1...", "limit": 5}',
  ].join("\n"),
  inputSchema: input,
  outputSchema: output,
  async handler(args, ctx) {
    if (args.address && !BECH32.test(args.address.trim())) throw new ToolError(`"${args.address}" is not a bech32 address (e.g. osmo1...).`);
    const parts =[args.query?.trim(), args.address ? `message.sender='${args.address.trim()}'` : undefined].filter(
      (p): p is string => !!p,
    );
    if (!parts.length) throw new ToolError("Pass `query` (a CometBFT event query such as \"message.sender='osmo1...'\") or `address`.");
    const q = parts.join(" AND ");
    const resolved = await resolveChain(ctx, args.chain);
    const client = ctx.services.client(resolved.chain);
    const r = await client.txSearch(q, { page: args.page, perPage: args.limit, orderBy: args.order, signal: ctx.signal });
    if (!r.ok) {
      const hint = /page should be within|page/i.test(r.error.message)
        ? " The page is past the last result."
        : " Check the query syntax (key='value' pairs joined with AND, e.g. \"message.sender='osmo1...'\"); some public nodes disable tx indexing.";
      throw new ToolError(`tx_search on ${resolved.chain.name} failed: ${r.error.message}.${hint}`);
    }
    const schema = r.value.txs.length ? await loadSchema(ctx, resolved) : undefined;
    const times = await blockTimes(ctx, resolved.chain, r.value.txs.map((t) => t.height));
    const txs: z.input<typeof output>["txs"] = [];
    for (const t of r.value.txs) {
      const decoded = schema ? await decodeTx(t.txBytes, schema.registry) : undefined;
      const memo = decoded?.ok ? jsonField(decoded.value.json, "body", "memo") : undefined;
      const item: (typeof txs)[number] = {
        hash: t.hash,
        height: t.height,
        code: t.code,
        success: t.code === 0,
        message_types: decoded?.ok ? decoded.value.messageTypes : [],
        gas_used: t.gasUsed,
        decoder_link: txLink(resolved.chain.name, t.hash, ctx.services.decoderUrl),
      };
      const time = times.get(t.height);
      if (time) item.time = time;
      if (typeof memo === "string" && memo) item.memo = memo;
      txs.push(item);
    }
    const heights = txs.map((t) => BigInt(t.height));
    const maxHeight = heights.length ? heights.reduce((a, b) => (b > a ? b : a)).toString() : null;
    const data: z.input<typeof output> = {
      ...chainMeta(resolved.chain),
      height: maxHeight,
      endpoint: r.value.endpoint,
      query: q,
      page: args.page,
      limit: args.limit,
      total_count: r.value.totalCount,
      txs,
    };
    if (args.page * args.limit < r.value.totalCount) data.next_page = args.page + 1;
    const lines = txs.slice(0, 5).map((t) => `${t.height} ${t.success ? "ok" : "failed"} ${summarizeTypes(t.message_types)}`);
    return {
      data,
      summary: `${r.value.totalCount} tx(s) match ${q} on ${resolved.chain.name}; showing ${txs.length} (page ${args.page}).${lines.length ? ` ${lines.join(" | ")}` : ""}`,
    };
  },
};
