import { decodeBytes, payloadLink, sniffInput, type Detection } from "@interchain/core";
import { z } from "zod";
import { ToolError, metaShape, type ToolDef } from "../guard.js";
import { chainArg, chainMeta, loadSchema, normalizeMethodPath, normalizeTypeName, resolveChain, schemaInfoSchema, schemaMeta } from "./common.js";

const MAX_INPUT_BYTES = 1_000_000;

const input = z.object({
  data: z.string().min(1).describe("Protobuf bytes as base64 (standard or URL-safe) or hex (0x optional)."),
  chain: chainArg
    .default("cosmoshub")
    .describe('Chain whose descriptors to decode with (default "cosmoshub"). Use the chain the bytes came from for chain-specific types.'),
  type: z
    .string()
    .optional()
    .describe('Message type to decode as, e.g. "cosmos.tx.v1beta1.TxRaw" or a type URL "/cosmos.bank.v1beta1.MsgSend". Omit to auto-detect.'),
  query_path: z
    .string()
    .optional()
    .describe('Decode as the response of this query method, e.g. "/cosmos.bank.v1beta1.Query/AllBalances".'),
});

const output = z.object({
  ...metaShape,
  chain_id: z.string(),
  schema: schemaInfoSchema,
  kind: z.enum(["tx", "message", "wire"]).describe("tx = TxRaw, message = a known type, wire = unknown type (raw protobuf field tree)."),
  type_name: z.string().optional(),
  json: z.unknown().optional().describe("Decoded proto JSON (tx and message kinds)."),
  wire: z.unknown().optional().describe("Raw field tree when no type fits: field number, wire type, value, nested fields."),
  hash: z.string().optional().describe("Tx hash, for kind tx."),
  message_types: z.array(z.string()).optional(),
  unknown_field_count: z.number().optional(),
  issues: z.array(z.object({ kind: z.string(), path: z.string(), detail: z.string() })).optional(),
  detection: z
    .object({
      confidence: z.number(),
      label: z.enum(["high", "medium", "low"]),
      candidates: z.array(z.object({ type_name: z.string(), score: z.number() })),
    })
    .optional()
    .describe("Present when the type was auto-detected."),
  decoder_link: z.string().describe("Decoder share link that re-decodes these bytes in the browser."),
  decoder_link_fragment: z.boolean().describe("True when the payload is in the URL fragment (large payloads; never sent to a server)."),
});

export const decode: ToolDef<typeof input, typeof output> = {
  name: "decode",
  title: "Decode protobuf bytes",
  description: [
    "Decode Cosmos protobuf bytes to readable JSON, offline against the chain's descriptors: a signed tx (TxRaw), an Any, any message type, or a query response. Without `type` or `query_path` the type is auto-detected; unknown bytes come back as a raw field tree. Returns a Decoder share link.",
    "Use it for bytes pasted from logs, explorers, wallets or IBC packets. For a tx hash use get_tx instead.",
    'Example input: {"chain": "osmosis", "data": "CpIBCo8BChwvY29zbW9zLmJhbmsudjFiZXRhMS5Nc2dTZW5k..."}',
  ].join("\n"),
  inputSchema: input,
  outputSchema: output,
  truncationHint: "Open decoder_link for the full decode.",
  async handler(args, ctx) {
    const sniffed = sniffInput(args.data);
    let bytes: Uint8Array;
    switch (sniffed.kind) {
      case "hex":
      case "base64":
        bytes = sniffed.bytes;
        break;
      case "txhash":
        if (!args.type && !args.query_path) {
          throw new ToolError("That looks like a tx hash (64 hex characters). Call get_tx with it. To decode it as 32 raw bytes anyway, pass `type`.");
        }
        bytes = sniffed.bytes;
        break;
      case "json":
        throw new ToolError("decode takes protobuf bytes (base64 or hex), not JSON. To build a request from JSON use query; to see a type's fields use describe_type.");
      case "empty":
        throw new ToolError("data is empty. Pass base64 or hex bytes.");
      case "invalid":
        throw new ToolError(`Could not read data: ${sniffed.reason}.`);
    }
    if (bytes.length > MAX_INPUT_BYTES) throw new ToolError(`data is ${bytes.length} bytes; the limit is ${MAX_INPUT_BYTES}.`);
    const resolved = await resolveChain(ctx, args.chain);
    const schema = await loadSchema(ctx, resolved);
    const typeName = args.type ? normalizeTypeName(args.type) : undefined;
    const queryPath = args.query_path ? normalizeMethodPath(args.query_path) : undefined;
    const r = await decodeBytes(schema.registry, bytes, { ...(typeName ? { typeName } : {}), ...(queryPath ? { queryPath } : {}) });
    if (!r.ok) {
      const hint = /Unknown (type|query method)/.test(r.error)
        ? ` Check the name with describe_type or list_query_services on ${resolved.chain.name}, or omit type to auto-detect.`
        : " Omit type/query_path to auto-detect, or try the chain the bytes came from.";
      throw new ToolError(`${r.error}.${hint}`);
    }
    const link = payloadLink(resolved.chain.name, bytes, {
      base: ctx.services.decoderUrl,
      ...(typeName ? { typeName } : {}),
      ...(queryPath ? { queryPath } : {}),
    });
    const data: z.input<typeof output> = {
      ...chainMeta(resolved.chain),
      ...schemaMeta(schema),
      schema: schema.info,
      kind: r.value.kind,
      decoder_link: link.url,
      decoder_link_fragment: link.fragment,
    };
    if (r.value.detection) data.detection = detectionOut(r.value.detection);
    let summary: string;
    if (r.value.kind === "wire") {
      data.wire = r.value.fields;
      summary = `No known type fits these ${bytes.length} bytes on ${resolved.chain.name}; returning the raw protobuf field tree. Pass type or query_path if you know it.`;
    } else {
      const res = r.value.result;
      data.type_name = res.typeName;
      data.json = res.json;
      data.unknown_field_count = res.unknownFieldCount;
      if (res.issues.length) data.issues = res.issues;
      if (r.value.kind === "tx") {
        data.hash = r.value.result.hash;
        data.message_types = r.value.result.messageTypes;
      }
      const conf = r.value.detection ? ` (auto-detected, ${r.value.detection.label} confidence)` : "";
      summary = `Decoded ${bytes.length} bytes as ${res.typeName}${conf}${res.unknownFieldCount ? `, ${res.unknownFieldCount} unknown field(s)` : ""}.`;
    }
    return { data, summary: `${summary} Decoder: ${link.url.length > 300 ? `${link.url.slice(0, 120)}...` : link.url}` };
  },
};

function detectionOut(d: Detection) {
  const all = [d.winner, ...d.runnersUp].filter((c) => c !== undefined).slice(0, 4);
  return {
    confidence: Math.round(d.confidence * 1000) / 1000,
    label: d.label,
    candidates: all.map((c) => ({ type_name: c.typeName, score: Math.round(c.score * 1000) / 1000 })),
  };
}
