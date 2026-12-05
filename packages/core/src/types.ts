import type { JsonValue } from "@bufbuild/protobuf";

/** Plain, serialisable decode tree shared by the web UI and the MCP server. */
export interface DecodeNode {
  /** Field name, list index (`[0]`), or map key. */
  name: string;
  /** Fully qualified message or enum name, or a scalar kind (`string`, `uint64`...). */
  typeName?: string;
  /** Rendered scalar value. Absent for messages, lists and maps. */
  value?: string | number | boolean | null;
  children?: DecodeNode[];
  /** True for fields not in the schema, and Any payloads whose type is unknown. */
  unknown?: boolean;
  /** Short readable hint: bech32 prefix, IBC denom, JSON payload, ... */
  hint?: string;
}

export interface DecodeIssue {
  kind: "unknown_field" | "unresolved_any" | "depth_limit" | "invalid_json";
  /** Dotted path to the place in the output, e.g. `body.messages[0].msg`. */
  path: string;
  detail: string;
}

export interface DecodedMessage {
  typeName: string;
  json: JsonValue;
  tree: DecodeNode;
  /** Fields not in the schema plus Any payloads whose type is not in the registry. */
  unknownFieldCount: number;
  issues: DecodeIssue[];
}

export interface DecodedTx extends DecodedMessage {
  typeName: "cosmos.tx.v1beta1.TxRaw";
  /** Uppercase hex SHA-256 of the TxRaw bytes. */
  hash: string;
  /** `@type` of each message in the body, in order. */
  messageTypes: string[];
}

export type DecodeResult<T> = { ok: true; value: T } | { ok: false; error: string };
