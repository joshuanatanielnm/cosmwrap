import type { DescMethod, Registry } from "@bufbuild/protobuf";
import { decodeAs } from "./walk.js";
import type { DecodeResult, DecodedMessage } from "./types.js";

/** Resolve `/cosmos.bank.v1beta1.Query/AllBalances` to its method descriptor. */
export function resolveMethod(registry: Registry, path: string): DescMethod | undefined {
  const m = /^\/?([\w.]+)\/(\w+)$/.exec(path.trim());
  if (!m) return undefined;
  const service = registry.getService(m[1] ?? "");
  return service?.methods.find((x) => x.name === m[2]);
}

/** Decode an abci_query response value by gRPC method path. */
export function decodeQueryResponse(registry: Registry, path: string, bytes: Uint8Array): DecodeResult<DecodedMessage> {
  const method = resolveMethod(registry, path);
  if (!method) return { ok: false, error: `Unknown query method ${path}` };
  try {
    return { ok: true, value: decodeAs(method.output, bytes, registry) };
  } catch (e) {
    return { ok: false, error: `Response does not decode as ${method.output.typeName}: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** Every query method in the registry (services named Query or Service). */
export function listQueryMethods(registry: Registry): { path: string; method: DescMethod }[] {
  const out: { path: string; method: DescMethod }[] = [];
  for (const t of registry) {
    if (t.kind !== "service") continue;
    if (!/\.(Query|Service)$/.test(t.typeName)) continue;
    for (const m of t.methods) {
      if (m.methodKind !== "unary") continue;
      out.push({ path: `/${t.typeName}/${m.name}`, method: m });
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
