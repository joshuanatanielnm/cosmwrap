import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildRegistry, parseDescriptorSet } from "./registry.js";
import type { SnapshotManifest } from "./snapshots.js";

const dir = join(import.meta.dirname, "../snapshots");
const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as SnapshotManifest;

describe("committed snapshots", () => {
  for (const s of manifest.snapshots) {
    it(`${s.file} builds a complete registry`, () => {
      const { registry, report } = buildRegistry(parseDescriptorSet(new Uint8Array(readFileSync(join(dir, s.file)))));
      expect(report.dropped).toEqual([]);
      for (const t of ["cosmos.tx.v1beta1.TxRaw", "cosmos.bank.v1beta1.MsgSend", "cosmos.crypto.secp256k1.PubKey"]) {
        expect(registry.getMessage(t), t).toBeDefined();
      }
    });
  }
});
