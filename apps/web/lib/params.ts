import { normalizeHash } from "@interchain/transport";
import { z } from "zod";
import { chainSchema } from "./chains";

export const txParams = z.object({
  chain: chainSchema,
  hash: z.string().transform((h, ctx) => {
    const n = normalizeHash(h);
    if (!n) {
      ctx.addIssue({ code: "custom", message: "Not a tx hash" });
      return z.NEVER;
    }
    return n;
  }),
});

const typeName = z.string().regex(/^[\w.]+$/).max(200);
const queryPath = z.string().regex(/^\/?[\w.]+\/\w+$/).max(200);

/** `/d?c=&b=&t=&q=`. `b` may instead be in the fragment, which only the browser sees. */
export const payloadParams = z.object({
  c: chainSchema,
  b: z.string().regex(/^[A-Za-z0-9_\-+/=]+$/).max(100_000).optional(),
  t: typeName.optional(),
  q: queryPath.optional(),
});

export function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}
