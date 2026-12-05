// Response size cap. Shrinks the biggest arrays (keeping their first items)
// and very long strings until the JSON fits, and reports what was cut. The
// result keeps its shape, so it still matches the tool's output schema.

export interface Cut {
  /** Dotted path, e.g. `response.validators` or `events[3].attributes`. */
  path: string;
  kept: number;
  total: number;
  unit: "items" | "chars";
}

export interface Capped<T> {
  value: T;
  bytes: number;
  originalBytes: number;
  cuts: Cut[];
}

const enc = new TextEncoder();
export const jsonBytes = (v: unknown) => enc.encode(JSON.stringify(v)).length;

/** Strings shorter than this are never cut. */
const MIN_STRING_CUT = 2_000;
const MAX_ROUNDS = 64;

interface Candidate {
  path: string;
  parent: Record<string, unknown> | unknown[];
  key: string | number;
  size: number;
  kind: "array" | "string";
}

export function capJson<T>(value: T, maxBytes: number): Capped<T> {
  const originalBytes = jsonBytes(value);
  if (originalBytes <= maxBytes) return { value, bytes: originalBytes, originalBytes, cuts: [] };
  const root = structuredClone(value);
  const cuts = new Map<string, Cut>();
  let bytes = originalBytes;
  for (let round = 0; round < MAX_ROUNDS && bytes > maxBytes; round++) {
    const best = largestCandidate(root);
    if (!best) break;
    const excess = bytes - maxBytes;
    if (best.kind === "array") {
      const arr = (best.parent as Record<string | number, unknown>)[best.key] as unknown[];
      const target = best.size - excess;
      let used = 2;
      let keep = 0;
      for (const item of arr) {
        const s = jsonBytes(item) + (keep ? 1 : 0);
        if (used + s > target) break;
        used += s;
        keep++;
      }
      keep = Math.max(1, Math.min(keep, arr.length - 1));
      const prev = cuts.get(best.path);
      cuts.set(best.path, { path: best.path, kept: keep, total: prev?.total ?? arr.length, unit: "items" });
      arr.length = keep;
    } else {
      const s = (best.parent as Record<string | number, unknown>)[best.key] as string;
      const keep = Math.max(MIN_STRING_CUT / 2, s.length - excess - 64);
      const prev = cuts.get(best.path);
      (best.parent as Record<string | number, unknown>)[best.key] = `${s.slice(0, keep)}…[truncated]`;
      cuts.set(best.path, { path: best.path, kept: keep, total: prev?.total ?? s.length, unit: "chars" });
    }
    bytes = jsonBytes(root);
  }
  return { value: root, bytes, originalBytes, cuts: [...cuts.values()] };
}

/** Walk once, sizing every node bottom-up; return the biggest cuttable array or string. */
function largestCandidate(root: unknown): Candidate | undefined {
  let best: Candidate | undefined;
  const consider = (c: Candidate) => {
    if (!best || c.size > best.size) best = c;
  };
  const size = (node: unknown, path: string, parent: Candidate["parent"] | undefined, key: string | number): number => {
    if (Array.isArray(node)) {
      let s = 2 + Math.max(0, node.length - 1);
      node.forEach((item, i) => (s += size(item, `${path}[${i}]`, node, i)));
      if (parent && node.length > 1) consider({ path, parent, key, size: s, kind: "array" });
      return s;
    }
    if (node && typeof node === "object") {
      const entries = Object.entries(node as Record<string, unknown>);
      let s = 2 + Math.max(0, entries.length - 1);
      for (const [k, v] of entries) {
        if (v === undefined) continue;
        s += jsonBytes(k) + 1 + size(v, path ? `${path}.${k}` : k, node as Record<string, unknown>, k);
      }
      return s;
    }
    const s = jsonBytes(node ?? null);
    // Top-level strings (chain, links, ...) are never cut.
    if (typeof node === "string" && parent && path.includes(".") && s > MIN_STRING_CUT) {
      consider({ path, parent, key, size: s, kind: "string" });
    }
    return s;
  };
  size(root, "", undefined, "");
  return best;
}
