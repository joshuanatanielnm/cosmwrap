---
name: protobuf-engine
description: How to work on the runtime Protobuf decoding engine (packages/core, packages/schemas) with @bufbuild/protobuf v2 and dynamic descriptors. Use for decoding TxRaw/Tx, Any unwrapping, query responses, type auto-detection, wire-format fallback, or descriptor registries.
---

# Protobuf engine

Core idea: **schemas are loaded at runtime as `FileDescriptorSet`s, never generated as code.** That is what lets one build decode any Cosmos chain. Do not add ts-proto / protoc-gen-es output for chain types to the engine.

## Library: @bufbuild/protobuf v2
Check the installed version first (`pnpm why @bufbuild/protobuf`) and read its `.d.ts` if unsure of an API; v2 differs a lot from v1 and from protobufjs.
- Build a registry from bytes: `fromBinary(FileDescriptorSetSchema, bytes)` -> `createFileRegistry(set)`. Combine registries (chain + WKT + cosmos-sdk base) with `createRegistry(...)`.
- Look up a message: `registry.getMessage("cosmos.tx.v1beta1.TxRaw")` -> `DescMessage`.
- Decode: `fromBinary(desc, bytes, { readUnknownFields: true })`.
- To JSON: `toJson(desc, msg, { registry, alwaysEmitImplicit: false })`. Pass the registry so `google.protobuf.Any` resolves.
- `Any`: `anyUnpack(any, registry)` returns `undefined` if the type is not in the registry; handle that, never throw.
- Use `@bufbuild/protobuf/wire` (`BinaryReader`) for the raw wire-tree fallback.

## Cosmos specifics you must handle
- `TxRaw` = `body_bytes`, `auth_info_bytes`, `signatures`. Decode `body_bytes` as `TxBody` and `auth_info_bytes` as `AuthInfo` separately; keep the original bytes for hashing.
- Tx hash = uppercase hex SHA-256 of the full TxRaw bytes (use `crypto.subtle`, isomorphic).
- `Any` nests: `MsgExec.msgs`, `MsgSubmitProposal.messages`, authz grants, ICA packets. Unpack recursively with a depth limit (e.g. 16).
- CosmWasm `msg` fields are raw JSON bytes: render as parsed JSON, not as protobuf.
- Amino/legacy JSON is out of scope.
- Query responses are decoded by **method path** (`/cosmos.bank.v1beta1.Query/AllBalances`): resolve service -> method -> output type from the registry.

## Type auto-detection
When the user gives no type: try `TxRaw`, then `Any`, then the chain's known query response types. Score each candidate by fields parsed cleanly with no unknown tags and no invalid UTF-8 in string fields; penalise empty decodes (many types "succeed" on garbage). Return `{ winner, confidence, runnersUp }`. Never claim certainty below the threshold.

## Unknown types
If nothing matches, return the raw wire tree (field number, wire type, value, nested guesses for length-delimited). This is a feature, not an error.

## Engine output shape
Return a plain serialisable tree (`DecodeNode { name, typeName, value, children, unknown?, hint? }`) plus canonical JSON. The UI and MCP both consume this; do not leak `@bufbuild` message objects out of core.

## Performance
Decoding should feel instant (<50ms for a normal tx). Cache registries per `chainId + appVersion`. Avoid re-parsing descriptor sets per decode.

## Tests
Every decoder change needs golden-file coverage; see the `testing` skill.
