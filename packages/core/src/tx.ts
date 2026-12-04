import type { JsonObject, JsonValue, Registry } from "@bufbuild/protobuf";
import { decodeAs } from "./walk.js";
import { toBase64, txHash } from "./encoding.js";
import type { DecodeResult, DecodedTx, DecodeNode } from "./types.js";
import { fromBinary } from "@bufbuild/protobuf";
import { reflect } from "@bufbuild/protobuf/reflect";

export const TX_RAW = "cosmos.tx.v1beta1.TxRaw";

/**
 * Decode a Cosmos TxRaw: body_bytes as TxBody and auth_info_bytes as AuthInfo,
 * every Any unpacked. The JSON has the same shape as the REST `tx` field.
 */
export async function decodeTx(bytes: Uint8Array, registry: Registry): Promise<DecodeResult<DecodedTx>> {
  const rawDesc = registry.getMessage(TX_RAW);
  const bodyDesc = registry.getMessage("cosmos.tx.v1beta1.TxBody");
  const authDesc = registry.getMessage("cosmos.tx.v1beta1.AuthInfo");
  if (!rawDesc || !bodyDesc || !authDesc) return { ok: false, error: "Registry has no cosmos.tx.v1beta1 types" };
  let raw;
  try {
    raw = reflect(rawDesc, fromBinary(rawDesc, bytes, { readUnknownFields: true }));
  } catch (e) {
    return { ok: false, error: `Not a TxRaw: ${errMsg(e)}` };
  }
  const f = (no: number) => {
    const field = rawDesc.fields.find((x) => x.number === no);
    if (!field) return undefined;
    return field;
  };
  const bodyField = f(1);
  const authField = f(2);
  const sigField = f(3);
  if (!bodyField || !authField || !sigField) return { ok: false, error: "Unexpected TxRaw schema" };
  const bodyBytes = raw.get(bodyField) as Uint8Array;
  const authBytes = raw.get(authField) as Uint8Array;
  const sigs = [...(raw.get(sigField) as Iterable<Uint8Array>)];

  let body, auth;
  try {
    body = decodeAs(bodyDesc, bodyBytes, registry, "body");
    auth = decodeAs(authDesc, authBytes, registry, "auth_info");
  } catch (e) {
    return { ok: false, error: `TxRaw body or auth info does not decode: ${errMsg(e)}` };
  }
  const rawUnknown = raw.getUnknown()?.length ?? 0;
  const signatures = sigs.map(toBase64);
  const json: JsonObject = { body: body.json, auth_info: auth.json, signatures };
  const messages = (body.json as JsonObject)["messages"];
  const messageTypes = Array.isArray(messages)
    ? messages.map((m: JsonValue) => (m && typeof m === "object" && !Array.isArray(m) ? String(m["@type"] ?? "") : ""))
    : [];
  const tree: DecodeNode = {
    name: "Tx",
    typeName: TX_RAW,
    children: [
      { ...body.tree, name: "body" },
      { ...auth.tree, name: "auth_info" },
      {
        name: "signatures",
        typeName: "repeated bytes",
        children: signatures.map((s, i) => ({ name: `[${i}]`, typeName: "bytes", value: s })),
      },
    ],
  };
  return {
    ok: true,
    value: {
      typeName: TX_RAW,
      hash: await txHash(bytes),
      json,
      tree,
      messageTypes,
      unknownFieldCount: body.unknownFieldCount + auth.unknownFieldCount + rawUnknown,
      issues: [...body.issues, ...auth.issues],
    },
  };
}

function errMsg(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}
