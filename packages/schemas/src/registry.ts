import { createFileRegistry, create, fromBinary, toBinary, type FileRegistry } from "@bufbuild/protobuf";
import {
  FileDescriptorSetSchema,
  type FileDescriptorProto,
  type FileDescriptorSet,
  file_google_protobuf_any,
  file_google_protobuf_api,
  file_google_protobuf_descriptor,
  file_google_protobuf_duration,
  file_google_protobuf_empty,
  file_google_protobuf_field_mask,
  file_google_protobuf_source_context,
  file_google_protobuf_struct,
  file_google_protobuf_timestamp,
  file_google_protobuf_type,
  file_google_protobuf_wrappers,
} from "@bufbuild/protobuf/wkt";

/** Well-known types always come from @bufbuild so their JSON mapping is the standard one. */
const WKT_FILES: FileDescriptorProto[] = [
  file_google_protobuf_descriptor,
  file_google_protobuf_any,
  file_google_protobuf_duration,
  file_google_protobuf_timestamp,
  file_google_protobuf_empty,
  file_google_protobuf_struct,
  file_google_protobuf_wrappers,
  file_google_protobuf_field_mask,
  file_google_protobuf_source_context,
  file_google_protobuf_type,
  file_google_protobuf_api,
].map((f) => f.proto);

export interface BuildReport {
  fileCount: number;
  /** Files dropped because a type they use is not defined anywhere. */
  dropped: { file: string; reason: string }[];
  /** Imports removed because the imported file is missing but nothing in the importer needs its types. */
  strippedImports: { file: string; import: string }[];
}

export interface BuiltRegistry {
  registry: FileRegistry;
  report: BuildReport;
}

/** Parse FileDescriptorSet bytes. `cosmos.reflection.v1` FileDescriptorsResponse has the same wire shape. */
export function parseDescriptorSet(bytes: Uint8Array): FileDescriptorSet {
  return fromBinary(FileDescriptorSetSchema, bytes);
}

export function serializeDescriptorSet(files: FileDescriptorProto[]): Uint8Array {
  return toBinary(FileDescriptorSetSchema, create(FileDescriptorSetSchema, { file: files }));
}

/**
 * Build one registry from descriptor files gathered from chains. Real chain
 * descriptor sets are messy: duplicate files, files whose imports are not
 * served (gogoproto, cosmos_proto) and occasional broken files. This merges by
 * file name (first wins), swaps in standard well-known types, strips imports
 * that only carry options, drops files that really cannot resolve, and adds the
 * rest in dependency order.
 */
export function buildRegistry(...sets: (FileDescriptorSet | FileDescriptorProto[])[]): BuiltRegistry {
  const byName = new Map<string, FileDescriptorProto>();
  for (const f of WKT_FILES) byName.set(f.name, f);
  for (const set of sets) {
    for (const f of Array.isArray(set) ? set : set.file) {
      if (!byName.has(f.name)) byName.set(f.name, f);
    }
  }
  const report: BuildReport = { fileCount: 0, dropped: [], strippedImports: [] };

  // Fix up missing imports until stable.
  let changed = true;
  while (changed) {
    changed = false;
    const defined = definedTypes(byName.values());
    for (const [name, f] of byName) {
      const missing = f.dependency.filter((d) => !byName.has(d));
      if (!missing.length) continue;
      const unresolved = referencedTypes(f).filter((t) => !defined.has(t));
      if (unresolved.length) {
        byName.delete(name);
        report.dropped.push({ file: name, reason: `missing ${missing.join(", ")} (needs ${unresolved[0]})` });
      } else {
        const keep = f.dependency.filter((d) => byName.has(d));
        for (const m of missing) report.strippedImports.push({ file: name, import: m });
        byName.set(name, { ...f, dependency: keep, publicDependency: [], weakDependency: [] });
      }
      changed = true;
    }
  }

  const ordered = topoSort(byName);
  try {
    const registry = createFileRegistry(create(FileDescriptorSetSchema, { file: ordered }));
    report.fileCount = ordered.length;
    return { registry, report };
  } catch {
    // Slow path: add files one by one and skip the ones that fail.
    return buildIncrementally(ordered, report);
  }
}

function buildIncrementally(ordered: FileDescriptorProto[], report: BuildReport): BuiltRegistry {
  const ok: FileDescriptorProto[] = [];
  const okNames = new Set<string>();
  for (const f of ordered) {
    if (f.dependency.some((d) => !okNames.has(d))) {
      report.dropped.push({ file: f.name, reason: "depends on a dropped file" });
      continue;
    }
    try {
      createFileRegistry(create(FileDescriptorSetSchema, { file: [...ok, f] }));
      ok.push(f);
      okNames.add(f.name);
    } catch (e) {
      report.dropped.push({ file: f.name, reason: e instanceof Error ? e.message : String(e) });
    }
  }
  report.fileCount = ok.length;
  return { registry: createFileRegistry(create(FileDescriptorSetSchema, { file: ok })), report };
}

function topoSort(byName: Map<string, FileDescriptorProto>): FileDescriptorProto[] {
  const out: FileDescriptorProto[] = [];
  const state = new Map<string, 1 | 2>();
  const visit = (name: string) => {
    const s = state.get(name);
    if (s === 2 || s === 1) return; // done, or an import cycle (invalid proto; let the builder decide)
    const f = byName.get(name);
    if (!f) return;
    state.set(name, 1);
    for (const d of f.dependency) visit(d);
    state.set(name, 2);
    out.push(f);
  };
  for (const name of [...byName.keys()].sort()) visit(name);
  return out;
}

function definedTypes(files: Iterable<FileDescriptorProto>): Set<string> {
  const out = new Set<string>();
  for (const f of files) {
    const prefix = f.package ? `.${f.package}.` : ".";
    const walk = (msgs: FileDescriptorProto["messageType"], p: string) => {
      for (const m of msgs) {
        out.add(p + m.name);
        for (const e of m.enumType) out.add(`${p}${m.name}.${e.name}`);
        walk(m.nestedType, `${p}${m.name}.`);
      }
    };
    walk(f.messageType, prefix);
    for (const e of f.enumType) out.add(prefix + e.name);
  }
  return out;
}

function referencedTypes(f: FileDescriptorProto): string[] {
  const out: string[] = [];
  const walk = (msgs: FileDescriptorProto["messageType"]) => {
    for (const m of msgs) {
      for (const fld of [...m.field, ...m.extension]) {
        if (fld.typeName) out.push(fld.typeName);
        if (fld.extendee) out.push(fld.extendee);
      }
      walk(m.nestedType);
    }
  };
  walk(f.messageType);
  for (const ext of f.extension) {
    if (ext.typeName) out.push(ext.typeName);
    // Extensions of descriptor options (gogoproto etc.) are fine to keep: the extendee is a WKT.
    if (ext.extendee) out.push(ext.extendee);
  }
  for (const s of f.service) for (const m of s.method) out.push(m.inputType, m.outputType);
  return out;
}
