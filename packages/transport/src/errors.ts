import type { ChainError } from "@interchain/chains";

export interface TransportError {
  code: ChainError["code"] | "abci_error" | "bad_request";
  message: string;
  endpoint?: string;
  /** ABCI codespace and code when the node answered with an error. */
  codespace?: string;
  abciCode?: number;
}

export type TResult<T> = { ok: true; value: T } | { ok: false; error: TransportError };
