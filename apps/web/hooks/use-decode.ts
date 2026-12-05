"use client";

import { useEffect, useRef, useState } from "react";
import { findChain } from "@/lib/chains";
import { runDecode, type DecodeOutcome } from "@/lib/decode";
import { browserLoader } from "@/lib/schemas-browser";

export interface DecodeParams {
  chain: string;
  text: string;
  typeName?: string | undefined;
  queryPath?: string | undefined;
}

export interface DecodeState {
  /** The latest finished outcome. Kept while a newer decode runs, so the view does not jump. */
  outcome: DecodeOutcome | undefined;
  loading: boolean;
}

/**
 * Decodes in the browser whenever the input changes. Typing is debounced; a new
 * input aborts the previous tx fetch.
 */
export function useDecode(params: DecodeParams, debounceMs = 120): DecodeState {
  const [state, setState] = useState<DecodeState>({ outcome: undefined, loading: false });
  const seq = useRef(0);
  const { chain, text, typeName, queryPath } = params;

  useEffect(() => {
    const id = ++seq.current;
    const info = findChain(chain);
    if (!text.trim() || !info) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setState((s) => ({ ...s, loading: true }));
      const req = { chain: info, text, ...(typeName ? { typeName } : {}), ...(queryPath ? { queryPath } : {}) };
      runDecode(req, { loader: browserLoader(), signal: ctrl.signal })
        .then((outcome) => {
          if (id === seq.current) setState({ outcome, loading: false });
        })
        .catch((e: unknown) => {
          if (id !== seq.current) return;
          setState({
            outcome: {
              status: "error",
              chain,
              code: "decode",
              message: e instanceof Error ? e.message : String(e),
            },
            loading: false,
          });
        });
    }, debounceMs);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [chain, text, typeName, queryPath, debounceMs]);

  // Nothing to decode: show nothing, whatever an earlier input left behind.
  if (!text.trim() || !findChain(chain)) return { outcome: undefined, loading: false };
  return state;
}
