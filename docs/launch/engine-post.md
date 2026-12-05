# Build-in-public: decoding Cosmos without codegen (draft)

**One runtime engine, every chain's types.**

Most Cosmos tooling decodes with generated TypeScript for one SDK version. That breaks the moment a chain adds a module. Interchain Studio does it the other way round:

1. **Ask the chain for its schema.** `cosmos.reflection.v1` over `abci_query` returns every `.proto` file descriptor the app was built with. Neutron doesn't route it, so there we fall back to gRPC server reflection.
2. **Snapshot it per app version.** A `FileDescriptorSet` per chain and version (190 to 576 files, 50 to 170 KB compressed) is committed and loaded lazily.
3. **Build a registry at runtime** with `@bufbuild/protobuf` v2, dropping files whose imports can't resolve instead of failing.
4. **Walk the bytes.** Every `Any` is unpacked recursively (up to 16 levels), CosmWasm `msg` bytes are rendered as JSON, unknown fields are kept and reported.
5. **Guess the type when nobody says.** For unlabelled bytes the engine scores every candidate (TxRaw, Any, every query response type) by how cleanly the wire data fits, and lowers the confidence when candidates tie. Below 0.5 it shows the raw wire tree.

The gate before launch: 85 real transactions across Hub, Osmosis, Neutron and a local devnet, all decoded with zero unknown fields, recorded as golden files. Decoding takes about 3 ms; the network fetch is the slow part.

Same engine, two products: the Decoder web page and a read-only MCP server for coding agents.
