// Node-only: gather a chain's descriptors over native gRPC, for chains that do
// not route cosmos.reflection.v1 through abci_query (Neutron).
import * as grpc from "@grpc/grpc-js";
import { BinaryReader, BinaryWriter, WireType } from "@bufbuild/protobuf/wire";
import { fromBinary } from "@bufbuild/protobuf";
import { FileDescriptorProtoSchema, type FileDescriptorProto } from "@bufbuild/protobuf/wkt";

const strField = (no: number, v: string) => new BinaryWriter().tag(no, WireType.LengthDelimited).string(v).finish();

function readRepeatedStrings(bytes: Uint8Array, no: number): string[] {
  const r = new BinaryReader(bytes);
  const out: string[] = [];
  while (r.pos < r.len) {
    const [f, wt] = r.tag();
    if (f === no && wt === WireType.LengthDelimited) out.push(r.string());
    else r.skip(wt);
  }
  return out;
}

function makeClient(addr: string): grpc.Client {
  const plaintext = /^(localhost|127\.|0\.0\.0\.0)/.test(addr) || /:(9090|80)$/.test(addr);
  return new grpc.Client(addr, plaintext ? grpc.credentials.createInsecure() : grpc.credentials.createSsl(), {
    "grpc.max_receive_message_length": 128 << 20,
  });
}

function unary(client: grpc.Client, path: string, req: Uint8Array): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    client.makeUnaryRequest(
      path,
      (b: Uint8Array) => Buffer.from(b),
      (b: Buffer) => new Uint8Array(b),
      req,
      new grpc.Metadata(),
      { deadline: Date.now() + 30_000 },
      (err, res) => (err || !res ? reject(err ?? new Error("empty")) : resolve(res)),
    ),
  );
}

/** Sequential request/response over the grpc.reflection.v1alpha bidi stream. */
class ServerReflection {
  private readonly call: grpc.ClientDuplexStream<Uint8Array, Uint8Array>;
  private readonly waiters: ((d: Uint8Array | Error) => void)[] = [];

  constructor(client: grpc.Client) {
    this.call = client.makeBidiStreamRequest(
      "/grpc.reflection.v1alpha.ServerReflection/ServerReflectionInfo",
      (b: Uint8Array) => Buffer.from(b),
      (b: Buffer) => new Uint8Array(b),
      new grpc.Metadata(),
    );
    this.call.on("data", (d: Uint8Array) => this.waiters.shift()?.(d));
    this.call.on("error", (e: Error) => {
      for (const w of this.waiters.splice(0)) w(e);
    });
  }

  private ask(field: number, value: string): Promise<Uint8Array> {
    return new Promise((resolve, reject) => {
      this.waiters.push((d) => (d instanceof Error ? reject(d) : resolve(d)));
      this.call.write(strField(field, value));
    });
  }

  async listServices(): Promise<string[]> {
    const res = await this.ask(7, "*");
    const r = new BinaryReader(res);
    const names: string[] = [];
    while (r.pos < r.len) {
      const [f, wt] = r.tag();
      if (f === 6) {
        const inner = new BinaryReader(r.bytes());
        while (inner.pos < inner.len) {
          const [f2, wt2] = inner.tag();
          if (f2 === 1) names.push(...readRepeatedStrings(inner.bytes(), 1));
          else inner.skip(wt2);
        }
      } else r.skip(wt);
    }
    return names;
  }

  /** Returns serialized FileDescriptorProtos, or [] when the server does not know the symbol/file. */
  async files(kind: "symbol" | "filename", value: string): Promise<Uint8Array[]> {
    const res = await this.ask(kind === "symbol" ? 4 : 3, value);
    const r = new BinaryReader(res);
    const out: Uint8Array[] = [];
    while (r.pos < r.len) {
      const [f, wt] = r.tag();
      if (f === 4) {
        const inner = new BinaryReader(r.bytes());
        while (inner.pos < inner.len) {
          const [f2, wt2] = inner.tag();
          if (f2 === 1) out.push(inner.bytes());
          else inner.skip(wt2);
        }
      } else r.skip(wt);
    }
    return out;
  }

  end() {
    this.call.end();
  }
}

export interface GrpcGatherResult {
  files: FileDescriptorProto[];
  services: number;
  implementations: number;
  missing: string[];
}

export async function gatherViaGrpc(addr: string, log: (s: string) => void = () => {}): Promise<GrpcGatherResult> {
  const client = makeClient(addr);
  const refl = new ServerReflection(client);
  try {
    const services = await refl.listServices();
    // Every Any implementation the app registered (all Msgs, authorizations, pubkeys, proposals...).
    const impls: string[] = [];
    try {
      const ifaces = readRepeatedStrings(
        await unary(client, "/cosmos.base.reflection.v1beta1.ReflectionService/ListAllInterfaces", new Uint8Array()),
        1,
      );
      for (const iface of ifaces) {
        const res = await unary(
          client,
          "/cosmos.base.reflection.v1beta1.ReflectionService/ListImplementations",
          strField(1, iface),
        );
        impls.push(...readRepeatedStrings(res, 1).map((u) => u.replace(/^\//, "")));
      }
    } catch (e) {
      log(`  ListAllInterfaces failed: ${String(e)}`);
    }
    const packages = new Set(services.map((s) => s.slice(0, s.lastIndexOf("."))));
    const symbols = [...new Set([...services, ...impls, ...[...packages].map((p) => `${p}.Msg`)])];
    log(`  ${services.length} services, ${impls.length} implementations, ${symbols.length} symbols`);

    const files = new Map<string, FileDescriptorProto>();
    const missing: string[] = [];
    const add = (raw: Uint8Array[]) => {
      for (const b of raw) {
        const f = fromBinary(FileDescriptorProtoSchema, b);
        if (!files.has(f.name)) files.set(f.name, f);
      }
    };
    for (const s of symbols) {
      try {
        const got = await refl.files("symbol", s);
        if (!got.length && !s.endsWith(".Msg")) missing.push(s);
        add(got);
      } catch {
        if (!s.endsWith(".Msg")) missing.push(s);
      }
    }
    // Pull in any imports the server did not send along.
    for (let pass = 0; pass < 5; pass++) {
      const want = new Set<string>();
      for (const f of files.values()) for (const d of f.dependency) if (!files.has(d)) want.add(d);
      if (!want.size) break;
      for (const d of want) {
        try {
          add(await refl.files("filename", d));
        } catch {
          /* reported by buildRegistry */
        }
      }
    }
    return { files: [...files.values()], services: services.length, implementations: impls.length, missing };
  } finally {
    refl.end();
    client.close();
  }
}
