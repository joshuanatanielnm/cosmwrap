import type { ChainError, FetchLike, Result } from "./types.js";

export interface EndpointStatus {
  url: string;
  healthy: boolean;
  latestHeight?: string;
  latestBlockTime?: string;
  catchingUp?: boolean;
  error?: string;
}

export interface HealthOptions {
  fetch?: FetchLike;
  timeoutMs?: number;
  /** Blocks older than this are considered stale. Default 5 minutes. */
  maxBlockAgeMs?: number;
  now?: () => number;
}

/** Check a CometBFT RPC endpoint via `/status`. Never throws. */
export async function checkRpcHealth(url: string, opts: HealthOptions = {}): Promise<EndpointStatus> {
  const f = opts.fetch ?? globalThis.fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 5_000);
  try {
    const res = await f(`${url}/status`, { signal: ctrl.signal });
    if (!res.ok) return { url, healthy: false, error: `HTTP ${res.status}` };
    const body = (await res.json()) as {
      result?: { sync_info?: { latest_block_height?: string; latest_block_time?: string; catching_up?: boolean } };
    };
    const sync = body.result?.sync_info;
    if (!sync) return { url, healthy: false, error: "no sync_info" };
    const age = (opts.now ?? Date.now)() - Date.parse(sync.latest_block_time ?? "");
    const stale = !(age < (opts.maxBlockAgeMs ?? 5 * 60_000));
    const status: EndpointStatus = { url, healthy: !sync.catching_up && !stale, catchingUp: !!sync.catching_up };
    if (sync.latest_block_height) status.latestHeight = sync.latest_block_height;
    if (sync.latest_block_time) status.latestBlockTime = sync.latest_block_time;
    if (stale) status.error = "latest block is stale";
    return status;
  } catch (e) {
    return { url, healthy: false, error: ctrl.signal.aborted ? "timeout" : String(e) };
  } finally {
    clearTimeout(timer);
  }
}

export interface PoolOptions {
  /** How long a "healthy" verdict is cached. Default 3 minutes. */
  ttlMs?: number;
  /** How long a failed endpoint is skipped. Default 1 minute. */
  penaltyMs?: number;
  now?: () => number;
}

/**
 * Ordered endpoint list with sticky failover. Callers run a request through
 * `run`; the pool tries the preferred endpoint first and moves down the list
 * on retryable failures (network, timeout, 5xx, 429).
 */
export class EndpointPool {
  private readonly penalties = new Map<string, number>();
  private preferred: string | undefined;
  private preferredAt = 0;

  constructor(
    readonly urls: readonly string[],
    private readonly opts: PoolOptions = {},
  ) {}

  private now() {
    return (this.opts.now ?? Date.now)();
  }

  /** Endpoints in the order they will be tried. */
  order(): string[] {
    const now = this.now();
    const ok = this.urls.filter((u) => (this.penalties.get(u) ?? 0) <= now);
    const penalised = this.urls.filter((u) => (this.penalties.get(u) ?? 0) > now);
    const fresh = this.preferred && now - this.preferredAt < (this.opts.ttlMs ?? 180_000) ? this.preferred : undefined;
    const ordered = fresh && ok.includes(fresh) ? [fresh, ...ok.filter((u) => u !== fresh)] : ok;
    return [...ordered, ...penalised];
  }

  markGood(url: string) {
    this.preferred = url;
    this.preferredAt = this.now();
    this.penalties.delete(url);
  }

  markBad(url: string) {
    this.penalties.set(url, this.now() + (this.opts.penaltyMs ?? 60_000));
    if (this.preferred === url) this.preferred = undefined;
  }

  async run<T, E extends PoolError = ChainError>(
    attempt: (url: string) => Promise<Result<T, E>>,
    isRetryable: (e: E) => boolean = defaultRetryable,
  ): Promise<Result<T, E | ChainError> & { endpoint?: string }> {
    let last: Result<T, E> | undefined;
    for (const url of this.order()) {
      const r = await attempt(url);
      if (r.ok) {
        this.markGood(url);
        return { ...r, endpoint: url };
      }
      last = r;
      if (!isRetryable(r.error)) return { ...r, endpoint: url };
      this.markBad(url);
    }
    if (last) return last;
    const none: ChainError = { code: "no_healthy_endpoint", message: "No endpoints configured" };
    return { ok: false, error: none };
  }
}

/** Minimal error shape the pool understands. */
export interface PoolError {
  code: string;
  message: string;
}

export function defaultRetryable(e: PoolError): boolean {
  if (e.code === "network" || e.code === "timeout") return true;
  if (e.code === "http") return /HTTP (5\d\d|429)/.test(e.message);
  return false;
}
