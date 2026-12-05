import type { ChainClient, TResult } from "@interchain/transport";
import type { FileDescriptorSet } from "@bufbuild/protobuf/wkt";
import { parseDescriptorSet } from "./registry.js";

export const REFLECTION_V1_PATH = "/cosmos.reflection.v1.ReflectionService/FileDescriptors";

/**
 * Ask the chain for every registered proto file via `cosmos.reflection.v1`
 * over `abci_query`. Works on chains that route the reflection service through
 * the ABCI query router (Cosmos Hub and Osmosis do; Neutron does not, and needs
 * the gRPC path in tools/snapshot or a server proxy).
 */
export async function fetchReflectionDescriptors(
  client: ChainClient,
  opts: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<TResult<{ set: FileDescriptorSet; bytes: Uint8Array; height: string; endpoint: string }>> {
  const r = await client.abciQuery(REFLECTION_V1_PATH, new Uint8Array(), { timeoutMs: opts.timeoutMs ?? 30_000, ...(opts.signal ? { signal: opts.signal } : {}) });
  if (!r.ok) return r;
  try {
    // FileDescriptorsResponse { repeated FileDescriptorProto files = 1 } is wire-identical to FileDescriptorSet.
    const set = parseDescriptorSet(r.value.value);
    return { ok: true, value: { set, bytes: r.value.value, height: r.value.height, endpoint: r.value.endpoint } };
  } catch (e) {
    return { ok: false, error: { code: "invalid_response", message: `Bad reflection payload: ${String(e)}`, endpoint: r.value.endpoint } };
  }
}
