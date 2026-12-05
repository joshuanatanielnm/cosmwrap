"use client";

import { track } from "@vercel/analytics";

/**
 * Cookie-free product events (Vercel Web Analytics). Properties are coarse
 * labels only: never pasted bytes, hashes, addresses or memos.
 */
type Events = {
  decode: { chain: string; format: string; kind: string; type: string; unknown: string; source: string };
  decode_error: { chain: string; code: string };
  share_click: { chain: string; link: "tx" | "payload" | "fragment" };
  link_open: { chain: string; link: "tx" | "payload" | "fragment" };
  example_click: { chain: string; example: string };
};

export function trackEvent<K extends keyof Events>(name: K, props: Events[K]): void {
  try {
    track(name, props);
  } catch {
    /* analytics must never break the page */
  }
}

/** Strip anything user-supplied from page URLs before they are sent. */
export function scrubUrl(url: string): string {
  try {
    const u = new URL(url);
    u.search = "";
    u.hash = "";
    u.pathname = u.pathname.replace(/^\/([^/]+)\/tx\/[^/]+$/, "/$1/tx/[hash]");
    return u.toString();
  } catch {
    return url;
  }
}
