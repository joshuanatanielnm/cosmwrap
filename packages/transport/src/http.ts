import type { FetchLike } from "@interchain/chains";
import type { TResult } from "./errors.js";

export interface RequestOptions {
  fetch?: FetchLike;
  /** Default 10s. */
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** GET a JSON document with a timeout. Never throws. */
export async function getJson(url: string, opts: RequestOptions = {}): Promise<TResult<unknown>> {
  const f = opts.fetch ?? globalThis.fetch;
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(new Error("timeout")), opts.timeoutMs ?? 10_000);
  const onAbort = () => ctrl.abort(opts.signal?.reason);
  opts.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const res = await f(url, { signal: ctrl.signal, headers: { accept: "application/json" } });
    const text = await res.text();
    if (!res.ok) {
      // CometBFT returns JSON-RPC errors with HTTP 500; surface their message.
      return { ok: false, error: { code: "http", message: `HTTP ${res.status}: ${text.slice(0, 300)}`, endpoint: url } };
    }
    try {
      return { ok: true, value: JSON.parse(text) as unknown };
    } catch {
      return { ok: false, error: { code: "invalid_response", message: "Response is not JSON", endpoint: url } };
    }
  } catch (e) {
    if (opts.signal?.aborted) return { ok: false, error: { code: "network", message: "aborted", endpoint: url } };
    if (ctrl.signal.aborted) return { ok: false, error: { code: "timeout", message: "Request timed out", endpoint: url } };
    return { ok: false, error: { code: "network", message: e instanceof Error ? e.message : String(e), endpoint: url } };
  } finally {
    clearTimeout(timeout);
    opts.signal?.removeEventListener("abort", onAbort);
  }
}

/** A param value. Strings are sent quoted; `{ raw }` is sent as-is (hex `0x..` values). */
export type RpcParam = string | number | boolean | { raw: string };

function encodeParam(v: RpcParam): string {
  if (typeof v === "string") return JSON.stringify(v);
  if (typeof v === "object") return v.raw;
  return String(v);
}

/** CometBFT JSON-RPC over GET (no CORS preflight). Params are JSON-encoded per the URI convention. */
export async function rpcGet(
  base: string,
  method: string,
  params: Record<string, RpcParam | undefined>,
  opts: RequestOptions = {},
): Promise<TResult<unknown>> {
  const qs = Object.entries(params)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${encodeURIComponent(encodeParam(v as RpcParam))}`)
    .join("&");
  const r = await getJson(`${base}/${method}${qs ? `?${qs}` : ""}`, opts);
  if (!r.ok) return r;
  const body = r.value as { result?: unknown; error?: { message?: string; data?: string } };
  if (body.error) {
    const msg = [body.error.message, body.error.data].filter(Boolean).join(": ");
    const notFound = /not found/i.test(msg);
    return { ok: false, error: { code: notFound ? "not_found" : "invalid_response", message: msg, endpoint: base } };
  }
  return { ok: true, value: body.result };
}
