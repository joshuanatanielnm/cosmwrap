// Shared, long-lived state behind the tools: chain clients, registries, caches.
// One instance serves every MCP session (stdio connection or HTTP request).
import type { FileRegistry } from "@bufbuild/protobuf";
import type { ChainInfo, FetchLike } from "@interchain/chains";
import { DEFAULT_DECODER_URL } from "@interchain/core";
import { SchemaLoader, pickSnapshot, type SnapshotEntry, type SnapshotStore } from "@interchain/schemas";
import { ChainClient, type AppInfo, type TResult } from "@interchain/transport";
import { ChainDirectory } from "./chains.js";
import { RateLimiter } from "./ratelimit.js";
import { createFsSnapshotStore, findSnapshotDir } from "./snapshots.js";

export const TOOL_TIMEOUT_MS = 10_000;
/** Per RPC request: short enough that one failover fits in the tool deadline. */
export const REQUEST_TIMEOUT_MS = 6_000;
export const MAX_RESPONSE_BYTES = 100_000;
/** Chain whose descriptors stand in when a registry chain serves no reflection. */
export const FALLBACK_SCHEMA_CHAIN = "cosmoshub";

export interface ServicesOptions {
  fetch?: FetchLike;
  /** Base URL for Decoder share links. Default: env INTERCHAIN_DECODER_URL, else the public Decoder. */
  decoderUrl?: string;
  snapshots?: SnapshotStore;
  toolTimeoutMs?: number;
  requestTimeoutMs?: number;
  maxResponseBytes?: number;
  /** Try live cosmos.reflection.v1 when no snapshot matches the chain's app version. Default true. */
  reflection?: boolean;
  /** Calls per chain per minute; set for the hosted HTTP transport. */
  rateLimitPerMinute?: number;
  now?: () => number;
  log?: (message: string) => void;
}

export interface SchemaInfo {
  source: "snapshot" | "reflection" | "fallback";
  app_version: string;
  /** False when the descriptors were built for another app version than the chain runs. */
  exact_version: boolean;
  note?: string;
}

export interface Schema {
  registry: FileRegistry;
  info: SchemaInfo;
  /** Live app info when the chain answered; absent when decoding offline. */
  app?: AppInfo;
}

export type SchemaResult = { ok: true; value: Schema } | { ok: false; error: string };

const APP_INFO_TTL_MS = 30_000;

export class Services {
  readonly fetch: FetchLike;
  readonly decoderUrl: string;
  readonly toolTimeoutMs: number;
  readonly requestTimeoutMs: number;
  readonly maxResponseBytes: number;
  readonly reflection: boolean;
  readonly now: () => number;
  readonly log: (message: string) => void;
  readonly directory: ChainDirectory;
  readonly snapshots: SnapshotStore | undefined;
  readonly loader: SchemaLoader;
  readonly rateLimiter: RateLimiter | undefined;
  private readonly clients = new Map<string, ChainClient>();
  private readonly appInfos = new Map<string, { at: number; value: Promise<TResult<AppInfo>> }>();

  constructor(opts: ServicesOptions = {}) {
    this.fetch = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.decoderUrl = opts.decoderUrl ?? process.env["INTERCHAIN_DECODER_URL"] ?? DEFAULT_DECODER_URL;
    this.toolTimeoutMs = opts.toolTimeoutMs ?? TOOL_TIMEOUT_MS;
    this.requestTimeoutMs = opts.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
    this.maxResponseBytes = opts.maxResponseBytes ?? MAX_RESPONSE_BYTES;
    this.reflection = opts.reflection ?? true;
    this.now = opts.now ?? Date.now;
    this.log = opts.log ?? ((m) => process.stderr.write(`[interchain-mcp] ${m}\n`));
    const dir = opts.snapshots ? undefined : findSnapshotDir();
    this.snapshots = opts.snapshots ?? (dir ? createFsSnapshotStore(dir) : undefined);
    if (!this.snapshots) this.log("warning: no descriptor snapshots found; launch chains will need live reflection");
    this.loader = new SchemaLoader(this.snapshots ? { snapshots: this.snapshots } : {});
    this.directory = new ChainDirectory({ fetch: this.fetch, timeoutMs: this.requestTimeoutMs, now: this.now });
    this.rateLimiter = opts.rateLimitPerMinute ? new RateLimiter(opts.rateLimitPerMinute, 60_000, this.now) : undefined;
  }

  client(chain: ChainInfo): ChainClient {
    const key = `${chain.name}|${chain.rpc.join(",")}`;
    let c = this.clients.get(key);
    if (!c) {
      c = new ChainClient(chain, { fetch: this.fetch, timeoutMs: this.requestTimeoutMs });
      this.clients.set(key, c);
    }
    return c;
  }

  /** abci_info (app version + latest height), cached briefly per chain. */
  appInfo(chain: ChainInfo): Promise<TResult<AppInfo>> {
    const hit = this.appInfos.get(chain.name);
    if (hit && this.now() - hit.at < APP_INFO_TTL_MS) return hit.value;
    const value = this.client(chain).abciInfo();
    this.appInfos.set(chain.name, { at: this.now(), value });
    void value.then((r) => !r.ok && this.appInfos.delete(chain.name));
    return value;
  }

  async snapshotFor(chain: string): Promise<SnapshotEntry | undefined> {
    if (!this.snapshots) return undefined;
    try {
      return pickSnapshot(await this.snapshots.manifest(), chain)?.entry;
    } catch {
      return undefined;
    }
  }

  /**
   * Descriptors for a chain, cached per chain + app version by SchemaLoader:
   * bundled snapshot first, live reflection when the versions differ (or the
   * chain has no snapshot), and for registry chains without reflection the
   * Cosmos Hub snapshot as a best-effort stand-in for standard SDK modules.
   */
  async schema(chain: ChainInfo, opts: { launch: boolean }): Promise<SchemaResult> {
    const app = await this.appInfo(chain);
    const appVersion = app.ok ? app.value.appVersion : undefined;
    const client = app.ok && this.reflection ? this.client(chain) : undefined;
    const r = await this.loader.load(chain.name, {
      ...(appVersion ? { appVersion } : {}),
      ...(client ? { client } : {}),
    });
    const withApp = (s: Omit<Schema, "app">): Schema => (app.ok ? { ...s, app: app.value } : s);
    if (r.ok) {
      const info: SchemaInfo = { source: r.value.source, app_version: r.value.appVersion, exact_version: r.value.exactVersion };
      if (!app.ok) info.note = `Could not reach ${chain.name} for its app version (${app.error.message}); using the bundled snapshot.`;
      else if (!r.value.exactVersion) info.note = `Descriptors are from app version ${r.value.appVersion}; the chain runs ${appVersion}. New or changed types may not decode.`;
      return { ok: true, value: withApp({ registry: r.value.registry, info }) };
    }
    if (!opts.launch) {
      const fb = await this.loader.load(FALLBACK_SCHEMA_CHAIN);
      if (fb.ok) {
        return {
          ok: true,
          value: withApp({
            registry: fb.value.registry,
            info: {
              source: "fallback",
              app_version: fb.value.appVersion,
              exact_version: false,
              note: `${chain.name} did not serve its descriptors (cosmos.reflection.v1 over abci_query), so Cosmos Hub ${fb.value.appVersion} descriptors are used: standard SDK, IBC and wasm types work, chain-specific modules do not.`,
            },
          }),
        };
      }
    }
    const why = app.ok ? r.error.tried.join("; ") : `chain unreachable (${app.error.message})`;
    return { ok: false, error: `No descriptors for ${chain.name}: ${why}` };
  }
}
