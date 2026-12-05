import {
  ScalarType,
  type DescEnum,
  type DescField,
  type DescMessage,
  type DescMethod,
  type DescService,
  type JsonValue,
} from "@bufbuild/protobuf";
import { resolveMethod } from "@interchain/core";
import { z } from "zod";
import { ToolError, metaShape, type ToolDef } from "../guard.js";
import type { Schema } from "../services.js";
import { chainArg, chainMeta, loadSchema, normalizeMethodPath, normalizeTypeName, resolveChain, schemaInfoSchema, schemaMeta } from "./common.js";

const input = z.object({
  chain: chainArg,
  name: z
    .string()
    .min(1)
    .describe(
      'A message or enum name ("cosmos.bank.v1beta1.MsgSend", type URLs like "/cosmos.bank.v1beta1.MsgSend" work too), a query method path ("/cosmos.bank.v1beta1.Query/Balance") or a service ("cosmos.bank.v1beta1.Query").',
    ),
});

const fieldSchema = z.object({
  name: z.string().describe("Proto field name; the JSON key used by query requests and decoded output."),
  number: z.number(),
  type: z.string().describe('Scalar kind ("string", "uint64", ...), a message or enum type name, or "map<K, V>".'),
  label: z.enum(["singular", "optional", "repeated", "map"]),
  oneof: z.string().optional(),
  deprecated: z.boolean().optional(),
  comment: z.string().optional(),
});

const messageSchema = z.object({
  type_name: z.string(),
  comment: z.string().optional(),
  fields: z.array(fieldSchema),
  json_template: z.unknown().describe("Placeholder JSON in the shape the query tool accepts (64-bit ints and bytes are strings)."),
});

const output = z.object({
  ...metaShape,
  chain_id: z.string(),
  schema: schemaInfoSchema,
  kind: z.enum(["message", "enum", "method", "service"]),
  name: z.string(),
  comment: z.string().optional().describe("Doc comment, when the descriptors carry source info."),
  message: messageSchema.optional(),
  values: z.array(z.object({ name: z.string(), number: z.number(), comment: z.string().optional() })).optional(),
  request: messageSchema.optional(),
  response: messageSchema.optional(),
  methods: z.array(z.object({ path: z.string(), request_type: z.string(), response_type: z.string() })).optional(),
  note: z.string().optional(),
});

type Out = z.input<typeof output>;
type MessageOut = z.input<typeof messageSchema>;

export const describeType: ToolDef<typeof input, typeof output> = {
  name: "describe_type",
  title: "Describe a protobuf type",
  description: [
    "Describe a protobuf message, enum, query method or service from a chain's descriptors: field names, numbers, types and labels, plus a JSON template for building requests. Doc comments are included only when the chain's descriptors carry them (most don't).",
    "Use it before `query` to learn a method's request fields, or to explain a message type seen in a tx. Nested message types can be described in turn.",
    'Example input: {"chain": "osmosis", "name": "/cosmos.bank.v1beta1.Query/AllBalances"}',
  ].join("\n"),
  inputSchema: input,
  outputSchema: output,
  async handler(args, ctx) {
    const resolved = await resolveChain(ctx, args.chain);
    const schema = await loadSchema(ctx, resolved);
    const reg = schema.registry;
    const base = { ...chainMeta(resolved.chain), ...schemaMeta(schema), schema: schema.info };
    const raw = args.name.trim();
    const comment = (d: Commentable) => commentFor(d);
    const withComment = <T extends object>(o: T, d: Commentable): T & { comment?: string } => {
      const c = comment(d);
      return c ? { ...o, comment: c } : o;
    };

    // Method path: /pkg.Service/Method
    if (/^\/?[\w.]+\/\w+$/.test(raw) && !raw.includes("type.googleapis.com")) {
      const path = normalizeMethodPath(raw);
      const m = resolveMethod(reg, path);
      if (m) {
        const data: Out = withComment(
          { ...base, kind: "method" as const, name: path, request: describeMessage(m.input, reg), response: describeMessage(m.output, reg) },
          m,
        );
        if (m.methodKind !== "unary") data.note = `${m.methodKind} method: not callable through the query tool.`;
        return { data, summary: `${path}: request ${m.input.typeName} (${m.input.fields.length} fields), response ${m.output.typeName}.` };
      }
    }
    const name = normalizeTypeName(raw);
    const msg = reg.getMessage(name);
    if (msg) {
      const data: Out = withComment({ ...base, kind: "message" as const, name, message: describeMessage(msg, reg) }, msg);
      return { data, summary: `Message ${name} with ${msg.fields.length} field(s).` };
    }
    const en = reg.getEnum(name);
    if (en) {
      const values = en.values.map((v) => {
        const c = commentFor(v);
        return c ? { name: v.name, number: v.number, comment: c } : { name: v.name, number: v.number };
      });
      return { data: withComment({ ...base, kind: "enum" as const, name, values }, en), summary: `Enum ${name} with ${values.length} value(s).` };
    }
    const svc = reg.getService(name);
    if (svc) {
      const methods = svc.methods.map((m) => ({ path: `/${svc.typeName}/${m.name}`, request_type: m.input.typeName, response_type: m.output.typeName }));
      return { data: withComment({ ...base, kind: "service" as const, name, methods }, svc), summary: `Service ${name} with ${methods.length} method(s).` };
    }
    throw new ToolError(notFound(raw, schema, resolved.chain.name));
  },
};

function notFound(raw: string, schema: Schema, chain: string): string {
  const last = normalizeTypeName(raw).split(/[./]/).pop()?.toLowerCase() ?? "";
  const similar: string[] = [];
  if (last) {
    for (const t of schema.registry) {
      if ((t.kind === "message" || t.kind === "enum" || t.kind === "service") && t.typeName.toLowerCase().endsWith(`.${last}`)) {
        similar.push(t.typeName);
        if (similar.length >= 6) break;
      }
    }
  }
  return `No message, enum, service or query method named "${raw}" on ${chain}.${similar.length ? ` Similar: ${similar.join(", ")}.` : ""} Use fully qualified names ("cosmos.bank.v1beta1.MsgSend") or method paths ("/cosmos.bank.v1beta1.Query/Balance"); list_query_services lists the paths.`;
}

function describeMessage(desc: DescMessage, reg: Schema["registry"]): MessageOut {
  const out: MessageOut = {
    type_name: desc.typeName,
    fields: desc.fields.map((f) => describeField(f)),
    json_template: template(desc, reg, 0),
  };
  const c = commentFor(desc);
  if (c) out.comment = c;
  return out;
}

function describeField(f: DescField): z.input<typeof fieldSchema> {
  const out: z.input<typeof fieldSchema> = {
    name: f.name,
    number: f.number,
    type: fieldType(f),
    label: f.fieldKind === "list" ? "repeated" : f.fieldKind === "map" ? "map" : f.proto.proto3Optional ? "optional" : "singular",
  };
  if (f.oneof) out.oneof = f.oneof.name;
  if (f.deprecated) out.deprecated = true;
  const c = commentFor(f);
  if (c) out.comment = c;
  return out;
}

function scalarName(t: ScalarType): string {
  return (ScalarType[t] ?? "unknown").toLowerCase();
}

function fieldType(f: DescField): string {
  switch (f.fieldKind) {
    case "scalar":
      return scalarName(f.scalar);
    case "enum":
      return f.enum.typeName;
    case "message":
      return f.message.typeName;
    case "list":
      return f.listKind === "scalar" ? scalarName(f.scalar) : f.listKind === "enum" ? f.enum.typeName : f.message.typeName;
    case "map": {
      const v = f.mapKind === "scalar" ? scalarName(f.scalar) : f.mapKind === "enum" ? f.enum.typeName : f.message.typeName;
      return `map<${scalarName(f.mapKey)}, ${v}>`;
    }
  }
}

const TEMPLATE_DEPTH = 3;

function scalarTemplate(t: ScalarType): JsonValue {
  switch (t) {
    case ScalarType.STRING:
      return "";
    case ScalarType.BYTES:
      return "<base64>";
    case ScalarType.BOOL:
      return false;
    case ScalarType.INT64:
    case ScalarType.UINT64:
    case ScalarType.SINT64:
    case ScalarType.FIXED64:
    case ScalarType.SFIXED64:
      return "0";
    default:
      return 0;
  }
}

function enumTemplate(e: DescEnum): JsonValue {
  return e.values[0]?.name ?? 0;
}

function messageTemplate(m: DescMessage, reg: Schema["registry"], depth: number): JsonValue {
  switch (m.typeName) {
    case "google.protobuf.Any":
      return { "@type": "/<type URL>" };
    case "google.protobuf.Timestamp":
      return "1970-01-01T00:00:00Z";
    case "google.protobuf.Duration":
      return "0s";
  }
  if (m.typeName.startsWith("google.protobuf.")) return null;
  return depth >= TEMPLATE_DEPTH ? {} : template(m, reg, depth + 1);
}

/** Placeholder JSON for a message: proto field names, oneofs only their first member. */
function template(desc: DescMessage, reg: Schema["registry"], depth: number): JsonValue {
  const out: Record<string, JsonValue> = {};
  const seenOneofs = new Set<string>();
  for (const f of desc.fields) {
    if (f.oneof) {
      if (seenOneofs.has(f.oneof.name)) continue;
      seenOneofs.add(f.oneof.name);
    }
    switch (f.fieldKind) {
      case "scalar":
        out[f.name] = scalarTemplate(f.scalar);
        break;
      case "enum":
        out[f.name] = enumTemplate(f.enum);
        break;
      case "message":
        out[f.name] = messageTemplate(f.message, reg, depth);
        break;
      case "list":
        out[f.name] = [
          f.listKind === "scalar" ? scalarTemplate(f.scalar) : f.listKind === "enum" ? enumTemplate(f.enum) : messageTemplate(f.message, reg, depth),
        ];
        break;
      case "map":
        out[f.name] = {};
        break;
    }
  }
  return out;
}

// Doc comments live in the file's source_code_info, addressed by a path of
// field numbers and indexes into the FileDescriptorProto.
type Commentable = DescMessage | DescField | DescEnum | DescEnum["values"][number] | DescService | DescMethod;

function messagePath(d: DescMessage): number[] {
  if (d.parent) return [...messagePath(d.parent), 3, d.parent.proto.nestedType.indexOf(d.proto)];
  return [4, d.file.proto.messageType.indexOf(d.proto)];
}

function enumPath(e: DescEnum): number[] {
  if (e.parent) return [...messagePath(e.parent), 4, e.parent.proto.enumType.indexOf(e.proto)];
  return [5, e.file.proto.enumType.indexOf(e.proto)];
}

function pathOf(d: Commentable): { file: DescMessage["file"]; path: number[] } | undefined {
  switch (d.kind) {
    case "message":
      return { file: d.file, path: messagePath(d) };
    case "field":
      if (d.parent.kind !== "message") return undefined;
      return { file: d.parent.file, path: [...messagePath(d.parent), 2, d.parent.proto.field.indexOf(d.proto)] };
    case "enum":
      return { file: d.file, path: enumPath(d) };
    case "enum_value":
      return { file: d.parent.file, path: [...enumPath(d.parent), 2, d.parent.proto.value.indexOf(d.proto)] };
    case "service":
      return { file: d.file, path: [6, d.file.proto.service.indexOf(d.proto)] };
    case "rpc":
      return {
        file: d.parent.file,
        path: [6, d.parent.file.proto.service.indexOf(d.parent.proto), 2, d.parent.proto.method.indexOf(d.proto)],
      };
  }
}

function commentFor(d: Commentable): string | undefined {
  const where = pathOf(d);
  const locs = where?.file.proto.sourceCodeInfo?.location;
  if (!where || !locs?.length || where.path.includes(-1)) return undefined;
  const loc = locs.find((l) => l.path.length === where.path.length && l.path.every((n, i) => n === where.path[i]));
  const text = (loc?.leadingComments || loc?.trailingComments || "").trim();
  return text ? text.replace(/\n\s*/g, "\n") : undefined;
}
