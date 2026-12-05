// Copies the descriptor snapshots from @interchain/schemas into public/snapshots
// so the browser can lazy-load them per chain and the server can read them for
// share-link metadata and OG images. Runs before `dev` and `build`.
import { cp, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const manifest = fileURLToPath(import.meta.resolve("@interchain/schemas/snapshots/manifest.json"));
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "snapshots");
await mkdir(out, { recursive: true });
await cp(dirname(manifest), out, { recursive: true });
console.log(`snapshots: ${dirname(manifest)} -> public/snapshots`);
