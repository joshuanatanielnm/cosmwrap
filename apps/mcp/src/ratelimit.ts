/** Fixed-window, in-memory rate limit keyed by chain. Good enough for one hosted instance. */
export class RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(
    readonly limit: number,
    readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Count one call for `key`; returns how long to wait when over the limit. */
  take(key: string): { ok: true } | { ok: false; retryAfterMs: number } {
    const now = this.now();
    let w = this.windows.get(key);
    if (!w || now - w.start >= this.windowMs) {
      w = { start: now, count: 0 };
      this.windows.set(key, w);
      if (this.windows.size > 1_000) this.prune(now);
    }
    if (w.count >= this.limit) return { ok: false, retryAfterMs: w.start + this.windowMs - now };
    w.count++;
    return { ok: true };
  }

  private prune(now: number) {
    for (const [k, w] of this.windows) if (now - w.start >= this.windowMs) this.windows.delete(k);
  }
}
