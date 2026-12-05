import { createFetchSnapshotStore, SchemaLoader } from "@interchain/schemas";

// Snapshots are static files in public/snapshots (copied from @interchain/schemas
// at build time). Each chain's file is fetched only when that chain is first used.
let loader: SchemaLoader | undefined;

export function browserLoader(): SchemaLoader {
  loader ??= new SchemaLoader({ snapshots: createFetchSnapshotStore("/snapshots") });
  return loader;
}
