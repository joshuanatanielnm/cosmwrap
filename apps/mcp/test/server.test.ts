import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { afterEach, describe, expect, it } from "vitest";
import { createMcpServer, INSTRUCTIONS } from "../src/server.js";
import { servicesFor } from "./helpers.js";
import { OSMO_TX } from "./scenarios.js";

const b64 = readFileSync(new URL("../../../packages/core/test/fixtures/osmosis/send.b64", import.meta.url), "utf8").trim();

describe("MCP server over an in-memory transport", () => {
  let close: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await close?.();
    close = undefined;
  });

  async function connect() {
    const server = createMcpServer(servicesFor());
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const client = new Client({ name: "test-client", version: "0.0.0" });
    await client.connect(clientSide);
    close = async () => {
      await client.close();
      await server.close();
    };
    return client;
  }

  it("lists the nine read-only tools with input and output schemas", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ["chain_info", "decode", "describe_type", "get_balances", "get_tx", "list_chains", "list_query_services", "query", "search_txs"].sort(),
    );
    for (const t of tools) {
      expect(t.inputSchema.type).toBe("object");
      expect(t.outputSchema?.type).toBe("object");
      expect(t.outputSchema?.properties).toHaveProperty("chain");
      expect(t.outputSchema?.properties).toHaveProperty("height");
      expect(t.outputSchema?.properties).toHaveProperty("endpoint");
      expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
      expect(t.description).toMatch(/Example input:/);
    }
    const decode = tools.find((t) => t.name === "decode");
    expect(decode?.inputSchema.required).toEqual(["data"]);
  });

  it("serves instructions that state the read-only promise", async () => {
    const client = await connect();
    expect(client.getInstructions()).toBe(INSTRUCTIONS);
    expect(INSTRUCTIONS).toMatch(/Read-only/);
  });

  it("calls decode end to end", async () => {
    const client = await connect();
    const r = await client.callTool({ name: "decode", arguments: { chain: "osmosis", data: b64 } });
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent).toMatchObject({ chain: "osmosis", kind: "tx", hash: OSMO_TX });
    const text = (r.content as { type: string; text: string }[])[0]?.text ?? "";
    expect(text).toMatch(/^Decoded 323 bytes as cosmos\.tx\.v1beta1\.TxRaw/);
  });

  it("returns tool errors as isError results, not protocol errors", async () => {
    const client = await connect();
    const r = await client.callTool({ name: "get_tx", arguments: { hash: "nope" } });
    expect(r.isError).toBe(true);
    expect((r.content as { text: string }[])[0]?.text).toMatch(/not a tx hash/);
  });
});
