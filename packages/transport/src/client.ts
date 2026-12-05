import { EndpointPool, type ChainInfo, type FetchLike } from "@interchain/chains";
import { fromBase64, fromHex, toHex, txHash } from "./bytes.js";
import type { TResult, TransportError } from "./errors.js";
import { getJson, rpcGet, type RequestOptions } from "./http.js";

/** Every answer says where it came from, so tools can cite it. */
export interface Meta {
  chain: string;
  endpoint: string;
  height: string;
}

export interface AbciQueryResult extends Meta {
  value: Uint8Array;
}

export interface TxEventAttribute {
  key: string;
  value: string;
  index?: boolean;
}
export interface TxEvent {
  type: string;
  attributes: TxEventAttribute[];
}

export interface TxResult extends Meta {
  hash: string;
  /** Full TxRaw bytes as stored in the block. */
  txBytes: Uint8Array;
  code: number;
  codespace: string;
  log: string;
  gasWanted: string;
  gasUsed: string;
  events: TxEvent[];
  source: "rpc" | "rest";
}

export interface AppInfo extends Meta {
  appName: string;
  appVersion: string;
}

export interface ClientOptions {
  fetch?: FetchLike;
  timeoutMs?: number;
}

export interface CallOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** Read-only client for one chain: abci_query, tx by hash, tx_search, blocks. */
export class ChainClient {
  readonly rpcPool: EndpointPool;
  readonly restPool: EndpointPool;

  constructor(
    readonly chain: ChainInfo,
    private readonly opts: ClientOptions = {},
  ) {
    this.rpcPool = new EndpointPool(chain.rpc);
    this.restPool = new EndpointPool(chain.rest);
  }

  private req(call: CallOptions): RequestOptions {
    const r: RequestOptions = {};
    if (this.opts.fetch) r.fetch = this.opts.fetch;
    const t = call.timeoutMs ?? this.opts.timeoutMs;
    if (t !== undefined) r.timeoutMs = t;
    if (call.signal) r.signal = call.signal;
    return r;
  }

  /**
   * ABCI query by gRPC method path, e.g. `/cosmos.bank.v1beta1.Query/Balance`.
   * `data` is the protobuf-encoded request.
   */
  async abciQuery(
    path: string,
    data: Uint8Array = new Uint8Array(),
    call: CallOptions & { height?: number | string } = {},
  ): Promise<TResult<AbciQueryResult>> {
    const r = await this.rpcPool.run(async (url) => {
      const res = await rpcGet(
        url,
        "abci_query",
        {
          path,
          data: data.length ? { raw: `0x${toHex(data)}` } : undefined,
          height: call.height !== undefined && call.height !== 0 ? { raw: String(call.height) } : undefined,
          prove: false,
        },
        this.req(call),
      );
      if (!res.ok) return res;
      const resp = (res.value as { response?: AbciResponse }).response;
      if (!resp) return bad("invalid_response", "abci_query: no response", url);
      if (resp.code && resp.code !== 0) {
        const err: TransportError = {
          code: "abci_error",
          message: resp.log || `abci error code ${resp.code}`,
          endpoint: url,
          abciCode: resp.code,
        };
        if (resp.codespace) err.codespace = resp.codespace;
        return { ok: false, error: err };
      }
      return {
        ok: true as const,
        value: {
          chain: this.chain.name,
          endpoint: url,
          height: resp.height ?? "0",
          value: resp.value ? fromBase64(resp.value) : new Uint8Array(),
        },
      };
    }, retryable);
    return r;
  }

  async abciInfo(call: CallOptions = {}): Promise<TResult<AppInfo>> {
    return this.rpcPool.run(async (url) => {
      const res = await rpcGet(url, "abci_info", {}, this.req(call));
      if (!res.ok) return res;
      const resp = (res.value as { response?: { data?: string; version?: string; last_block_height?: string } })
        .response;
      if (!resp) return bad("invalid_response", "abci_info: no response", url);
      return {
        ok: true as const,
        value: {
          chain: this.chain.name,
          endpoint: url,
          height: resp.last_block_height ?? "0",
          appName: resp.data ?? "",
          appVersion: resp.version ?? "",
        },
      };
    }, retryable);
  }

  /** Look up a tx by hash: RPC `tx` first, REST + block as fallback. */
  async getTx(hash: string, call: CallOptions = {}): Promise<TResult<TxResult>> {
    const clean = normalizeHash(hash);
    if (!clean) return bad("bad_request", "Tx hash must be 64 hex characters");
    const viaRpc = await this.rpcPool.run(async (url) => {
      const res = await rpcGet(url, "tx", { hash: { raw: `0x${clean}` }, prove: false }, this.req(call));
      if (!res.ok) return res;
      return parseRpcTx(res.value as RpcTx, this.chain.name, url);
    }, retryable);
    if (viaRpc.ok || viaRpc.error.code === "bad_request" || this.chain.rest.length === 0) return viaRpc;
    const viaRest = await this.getTxViaRest(clean, call);
    // Prefer the RPC error if REST did not help either (e.g. both say not found).
    return viaRest.ok ? viaRest : viaRpc;
  }

  private async getTxViaRest(hash: string, call: CallOptions): Promise<TResult<TxResult>> {
    return this.restPool.run(async (url) => {
      const res = await getJson(`${url}/cosmos/tx/v1beta1/txs/${hash}`, this.req(call));
      if (!res.ok) return /HTTP 404/.test(res.error.message) ? { ok: false, error: { ...res.error, code: "not_found" } } : res;
      const tr = (res.value as { tx_response?: RestTxResponse }).tx_response;
      if (!tr?.height) return bad("invalid_response", "REST tx: no tx_response", url);
      // REST gives JSON, not bytes: fetch the block and find the tx with the matching hash.
      const block = await getJson(`${url}/cosmos/base/tendermint/v1beta1/blocks/${tr.height}`, this.req(call));
      if (!block.ok) return block;
      const txs = (block.value as { block?: { data?: { txs?: string[] } } }).block?.data?.txs ?? [];
      for (const b64 of txs) {
        const bytes = fromBase64(b64);
        if ((await txHash(bytes)) === hash) {
          return {
            ok: true as const,
            value: {
              chain: this.chain.name,
              endpoint: url,
              height: tr.height,
              hash,
              txBytes: bytes,
              code: tr.code ?? 0,
              codespace: tr.codespace ?? "",
              log: tr.raw_log ?? "",
              gasWanted: tr.gas_wanted ?? "0",
              gasUsed: tr.gas_used ?? "0",
              events: (tr.events ?? []).map(normalizeEvent),
              source: "rest" as const,
            },
          };
        }
      }
      return bad("invalid_response", "Tx not found in its block", url);
    }, retryable);
  }

  /** CometBFT tx_search. `perPage` is capped at 20. */
  async txSearch(
    query: string,
    call: CallOptions & { page?: number; perPage?: number; orderBy?: "asc" | "desc" } = {},
  ): Promise<TResult<{ txs: TxResult[]; totalCount: number } & Omit<Meta, "height">>> {
    return this.rpcPool.run(async (url) => {
      const res = await rpcGet(
        url,
        "tx_search",
        {
          query,
          prove: false,
          page: { raw: `"${call.page ?? 1}"` },
          per_page: { raw: `"${Math.min(call.perPage ?? 20, 20)}"` },
          order_by: call.orderBy ?? "desc",
        },
        this.req(call),
      );
      if (!res.ok) return res;
      const body = res.value as { txs?: RpcTx[]; total_count?: string };
      const txs: TxResult[] = [];
      for (const t of body.txs ?? []) {
        const p = parseRpcTx(t, this.chain.name, url);
        if (p.ok) txs.push(p.value);
      }
      return {
        ok: true as const,
        value: { chain: this.chain.name, endpoint: url, txs, totalCount: Number(body.total_count ?? txs.length) },
      };
    }, retryable);
  }

  /** Raw txs of a block (height omitted = latest). */
  async blockTxs(
    height?: number | string,
    call: CallOptions = {},
  ): Promise<TResult<Meta & { txs: Uint8Array[]; time: string }>> {
    return this.rpcPool.run(async (url) => {
      const res = await rpcGet(url, "block", { height: height ? { raw: String(height) } : undefined }, this.req(call));
      if (!res.ok) return res;
      const b = (res.value as { block?: { header?: { height?: string; time?: string }; data?: { txs?: string[] | null } } })
        .block;
      if (!b?.header) return bad("invalid_response", "block: no header", url);
      return {
        ok: true as const,
        value: {
          chain: this.chain.name,
          endpoint: url,
          height: b.header.height ?? "0",
          time: b.header.time ?? "",
          txs: (b.data?.txs ?? []).map(fromBase64),
        },
      };
    }, retryable);
  }
}

interface AbciResponse {
  code?: number;
  log?: string;
  value?: string | null;
  height?: string;
  codespace?: string;
}

interface RpcTx {
  hash?: string;
  height?: string;
  tx?: string;
  tx_result?: {
    code?: number;
    codespace?: string;
    log?: string;
    gas_wanted?: string;
    gas_used?: string;
    events?: RawEvent[];
  };
}

interface RawEvent {
  type?: string;
  attributes?: { key?: string | null; value?: string | null; index?: boolean }[];
}

interface RestTxResponse {
  height?: string;
  code?: number;
  codespace?: string;
  raw_log?: string;
  gas_wanted?: string;
  gas_used?: string;
  events?: RawEvent[];
}

function normalizeEvent(e: RawEvent): TxEvent {
  return {
    type: e.type ?? "",
    attributes: (e.attributes ?? []).map((a) => {
      const attr: TxEventAttribute = { key: a.key ?? "", value: a.value ?? "" };
      if (a.index !== undefined) attr.index = a.index;
      return attr;
    }),
  };
}

function parseRpcTx(t: RpcTx, chain: string, endpoint: string): TResult<TxResult> {
  if (!t.tx || !t.hash) return bad("invalid_response", "tx: missing tx bytes", endpoint);
  const r = t.tx_result ?? {};
  return {
    ok: true,
    value: {
      chain,
      endpoint,
      height: t.height ?? "0",
      hash: t.hash.toUpperCase(),
      txBytes: fromBase64(t.tx),
      code: r.code ?? 0,
      codespace: r.codespace ?? "",
      log: r.log ?? "",
      gasWanted: r.gas_wanted ?? "0",
      gasUsed: r.gas_used ?? "0",
      events: (r.events ?? []).map(normalizeEvent),
      source: "rpc",
    },
  };
}

export function normalizeHash(hash: string): string | undefined {
  const h = hash.trim().replace(/^0x/i, "").toUpperCase();
  return /^[0-9A-F]{64}$/.test(h) ? h : undefined;
}

function bad(code: TransportError["code"], message: string, endpoint?: string): { ok: false; error: TransportError } {
  const error: TransportError = { code, message };
  if (endpoint) error.endpoint = endpoint;
  return { ok: false, error };
}

function retryable(e: TransportError): boolean {
  if (e.code === "network" || e.code === "timeout" || e.code === "invalid_response") return true;
  // 404 from an RPC base URL means the proxy/backend lacks the route, not that the tx is missing.
  if (e.code === "http") return /HTTP (5\d\d|429|404)/.test(e.message);
  return false;
}

export { fromHex };
