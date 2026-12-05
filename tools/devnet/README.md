# Local devnet

Single-node Cosmos SDK chain in Docker. It is the fourth launch chain, used for transport tests and golden decode fixtures.

| | |
|---|---|
| Image | `ghcr.io/cosmos/simapp:0.53.4` (official simapp, Cosmos SDK v0.53.4; linux/amd64 + linux/arm64) |
| Chain ID | `interchain-devnet-1` |
| Denom | `stake` (bech32 prefix `cosmos`) |
| CometBFT RPC | `http://localhost:26657` (CORS `*`, kv tx indexer, so `tx?hash=0x...` works) |
| REST (LCD) | `http://localhost:1317` (CORS enabled) |
| gRPC | `localhost:9090` |
| Block time | about 1s (`timeout_commit = "1s"`) |
| Container / volume | `interchain-devnet` / `interchain-devnet-data` |

## Commands

```sh
tools/devnet/start.sh   # start (idempotent: prints "already running" if up)
tools/devnet/seed.sh    # broadcast 25 real txs, write tools/devnet/txs.json
tools/devnet/stop.sh    # remove container AND volume (full reset)
```

Reset from scratch: `tools/devnet/stop.sh && tools/devnet/start.sh && tools/devnet/seed.sh`.

`seed.sh` expects a fresh chain (labels assume, for example, that validator 2 doesn't exist yet). It waits for each tx to land, checks it with `curl localhost:26657/tx?hash=0x<HASH>` and fails if the result code is wrong. The hashes change on every reset because block times differ. After a reset, re-record any fixtures that depend on them.

`txs.json` is an array of `{"hash": "<UPPERCASE HEX>", "label": "<kebab>", "height": n, "code": n}`. It covers bank send, send with memo, multi-send, one tx with three messages (send + send + delegate), create-validator (ed25519 pubkey `Any`), delegate, redelegate, undelegate, edit-validator, withdraw rewards (plain, with commission, all), set-withdraw-addr, authz grant (send and generic), authz exec with a nested `MsgSend`, authz revoke, feegrant grant, send paid by a fee granter, gov submit-proposal with a nested `MsgSend`, deposit, vote, weighted vote, and one failed tx (`bank-send-insufficient-funds-failed`, code 5, included in a block).

## Accounts (keyring-backend `test`, inside the container)

Fixed mnemonics live in `entrypoint.sh`, so addresses stay the same across resets. They are for this devnet only.

| Key | Address | Genesis balance |
|---|---|---|
| validator | `cosmos1733gtfwmql7j4wxzz7clf482kn9v3dhkv476sk` (valoper `cosmosvaloper1733gtfwmql7j4wxzz7clf482kn9v3dhkfp20u9`) | 1,000,000,000,000 stake (100,000,000,000 bonded) |
| alice | `cosmos1nu9034m0q5nqwhsz8t83qvahzlwcm8dg6rc7ll` | 1,000,000,000,000 stake |
| bob | `cosmos13rfre5amdz6fssj9fn2f25ew2uamk8eeyx8scn` (runs offline validator 2 after seeding) | 1,000,000,000,000 stake |
| carol | `cosmos1mpuvjzuzp5h9z3he68u0n3knnlks5p623myv9p` | 1,000,000,000,000 stake |
| dave | `cosmos10n8wguj84hdt9q6tzvhvmlkaludphskjuwpxd2` | 1,000,000 stake (kept low on purpose, for the failed tx) |

Use the CLI in the container:

```sh
docker exec interchain-devnet simd q bank balances cosmos1nu9034m0q5nqwhsz8t83qvahzlwcm8dg6rc7ll
docker exec interchain-devnet simd tx bank send alice cosmos13rfre5amdz6fssj9fn2f25ew2uamk8eeyx8scn 1stake \
  --keyring-backend test --chain-id interchain-devnet-1 --fees 5000stake --yes
```

Genesis changes: gov `voting_period` 20s, `expedited_voting_period` 10s, `max_deposit_period` 60s; slashing `signed_blocks_window` 1,000,000, so the offline validator 2 never gets jailed. `minimum-gas-prices = 0stake`.

## Useful checks

```sh
curl -s localhost:26657/status | jq .result.sync_info.latest_block_height
curl -s 'http://localhost:26657/abci_query?path="/cosmos.bank.v1beta1.Query/TotalSupply"' | jq .result.response.code   # 0
curl -s 'http://localhost:26657/abci_query?path="/cosmos.reflection.v1.ReflectionService/FileDescriptors"' | jq .result.response.code   # 0 (about 900 KB of descriptors)
curl -s "localhost:26657/tx?hash=0x$(jq -r '.[0].hash' tools/devnet/txs.json)" | jq .result.height
```

## Troubleshooting

- **`docker pull` hangs or fails.** On older Docker Desktop builds, the `desktop` credential helper in `~/.docker/config.json` can hang, and the daemon can get `denied` from ghcr.io for anonymous pulls. When the pull fails, `start.sh` falls back to `fetch-image.py`, which downloads the public image through the registry HTTP API (python3 stdlib) and runs `docker load`. If the pull hangs instead of failing, run the scripts with an empty Docker config: `DOCKER_CONFIG=$(mktemp -d) tools/devnet/start.sh`. Put `{}` in `config.json` inside that directory if Docker complains.
- **Port already in use.** Something else is listening on 26657, 1317 or 9090. Stop it, or edit the `-p` mappings in `start.sh`.
- Overrides via env: `DEVNET_IMAGE`, `DEVNET_CONTAINER`, `DEVNET_VOLUME`, `DEVNET_CHAIN_ID`, `DEVNET_DENOM`, `DEVNET_RPC`, `DOCKER`.
