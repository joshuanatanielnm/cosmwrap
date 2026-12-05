import type { ChainInfo } from "@interchain/chains";
import { decodeBytes, sniffInput, TX_RAW, type AutoDecode } from "@interchain/core";
import type { SchemaLoader } from "@interchain/schemas";
import { ChainClient, type TxResult } from "@interchain/transport";

/** What the user asked to decode. Text is whatever was pasted. */
export interface DecodeRequest {
  chain: ChainInfo;
  text: string;
  typeName?: string;
  queryPath?: string;
}

export type InputFormat = "txhash" | "hex" | "base64";

export interface TxMeta {
  hash: string;
  height: string;
  code: number;
  codespace: string;
  log: string;
  gasUsed: string;
  gasWanted: string;
}

export interface SchemaInfo {
  appVersion: string;
  source: "snapshot" | "reflection";
  exactVersion: boolean;
}

export type DecodeOutcome =
  | {
      status: "ok";
      chain: string;
      format: InputFormat;
      bytes: Uint8Array;
      decoded: AutoDecode;
      schema: SchemaInfo;
      tx?: TxMeta;
      ms: number;
    }
  | { status: "error"; chain: string; format?: InputFormat; code: DecodeErrorCode; message: string; hint?: string };

export type DecodeErrorCode = "json" | "invalid" | "not_found" | "network" | "schema" | "decode";

export interface DecodeDeps {
  loader: SchemaLoader;
  signal?: AbortSignal;
}

// One client per chain so endpoint health (good/bad) carries across decodes.
const clients = new Map<string, ChainClient>();
function clientFor(chain: ChainInfo): ChainClient {
  const key = `${chain.name}:${chain.rpc.join(",")}`;
  let c = clients.get(key);
  if (!c) {
    c = new ChainClient(chain, { timeoutMs: 8000 });
    clients.set(key, c);
  }
  return c;
}

/**
 * The Decoder pipeline, shared by the browser and the server: sniff the input,
 * fetch the tx if it is a hash, load the chain's descriptors, decode.
 */
export async function runDecode(req: DecodeRequest, deps: DecodeDeps): Promise<DecodeOutcome | undefined> {
  const started = now();
  const chain = req.chain.name;
  const sniff = sniffInput(req.text);
  if (sniff.kind === "empty") return undefined;
  if (sniff.kind === "json") {
    return {
      status: "error",
      chain,
      code: "json",
      message: "That is already JSON.",
      hint: "Paste the raw bytes (base64 or hex) or a tx hash instead.",
    };
  }
  if (sniff.kind === "invalid") {
    return {
      status: "error",
      chain,
      code: "invalid",
      message: "Not a tx hash, hex or base64.",
      hint: "Paste raw tx bytes, an Any, a query response, or a 64-character tx hash.",
    };
  }

  const client = clientFor(req.chain);
  let bytes: Uint8Array;
  let tx: TxMeta | undefined;
  let format: InputFormat;
  if (sniff.kind === "txhash") {
    format = "txhash";
    const r = await client.getTx(sniff.hash, deps.signal ? { signal: deps.signal } : {});
    if (!r.ok) {
      const notFound = r.error.code === "not_found";
      return {
        status: "error",
        chain,
        format,
        code: notFound ? "not_found" : "network",
        message: notFound
          ? `No transaction ${shortHashText(sniff.hash)} on ${req.chain.prettyName}.`
          : `Could not reach ${req.chain.prettyName}: ${r.error.message}`,
        hint: notFound
          ? "Check the chain picker: the hash may belong to another chain."
          : req.chain.name === "devnet"
            ? "Is the local devnet running? Start it with tools/devnet/start.sh."
            : "Public endpoints are sometimes busy. Try again in a moment.",
      };
    }
    bytes = r.value.txBytes;
    tx = txMeta(r.value);
  } else {
    format = sniff.kind;
    bytes = sniff.bytes;
  }

  const schema = await deps.loader.load(chain);
  if (!schema.ok) {
    return {
      status: "error",
      chain,
      format,
      code: "schema",
      message: `Could not load the ${req.chain.prettyName} schema.`,
      hint: schema.error.tried.join("; "),
    };
  }
  const typeName = req.typeName ?? (tx ? TX_RAW : undefined);
  const opts: { typeName?: string; queryPath?: string } = {};
  if (req.queryPath) opts.queryPath = req.queryPath;
  else if (typeName) opts.typeName = typeName;
  const r = await decodeBytes(schema.value.registry, bytes, opts);
  if (!r.ok) {
    return {
      status: "error",
      chain,
      format,
      code: "decode",
      message: r.error,
      hint: "Clear the pinned type or query path to let the Decoder detect it.",
    };
  }
  const out: DecodeOutcome = {
    status: "ok",
    chain,
    format,
    bytes,
    decoded: r.value,
    schema: {
      appVersion: schema.value.appVersion,
      source: schema.value.source,
      exactVersion: schema.value.exactVersion,
    },
    ms: Math.round(now() - started),
  };
  if (tx) out.tx = tx;
  return out;
}

function txMeta(t: TxResult): TxMeta {
  return {
    hash: t.hash,
    height: String(t.height),
    code: t.code,
    codespace: t.codespace,
    log: t.log,
    gasUsed: t.gasUsed,
    gasWanted: t.gasWanted,
  };
}

function shortHashText(h: string) {
  return `${h.slice(0, 8)}…`;
}

function now() {
  return globalThis.performance?.now() ?? Date.now();
}

/** Bucket for analytics: never the count itself tied to a payload. */
export function unknownBucket(n: number): string {
  if (n === 0) return "0";
  if (n <= 5) return "1-5";
  return "6+";
}
