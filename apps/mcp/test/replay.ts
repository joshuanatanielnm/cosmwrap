// Record and replay HTTP exchanges so tool tests run offline against real chain answers.
import type { FetchLike } from "@interchain/chains";

export interface Exchange {
  url: string;
  status: number;
  body: string;
}

export interface Fixture {
  recordedAt: string;
  exchanges: Exchange[];
}

/** A fetch that serves recorded responses by exact URL and fails everything else (offline). */
export function replayFetch(fixture: Fixture | undefined, seen?: string[]): FetchLike {
  const byUrl = new Map((fixture?.exchanges ?? []).map((e) => [e.url, e]));
  return async (url) => {
    seen?.push(url);
    const e = byUrl.get(url);
    if (!e) throw new TypeError(`offline test: no recorded response for ${url}`);
    return new Response(e.body, { status: e.status, headers: { "content-type": "application/json" } });
  };
}

/** Wrap a real fetch and keep every exchange (first response per URL). */
export function recordingFetch(inner: FetchLike): { fetch: FetchLike; exchanges: Exchange[] } {
  const exchanges: Exchange[] = [];
  return {
    exchanges,
    fetch: async (url, init) => {
      const res = await inner(url, init);
      const body = await res.text();
      if (!exchanges.some((e) => e.url === url)) exchanges.push({ url, status: res.status, body });
      return new Response(body, { status: res.status, headers: res.headers });
    },
  };
}
