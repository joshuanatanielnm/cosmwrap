#!/bin/sh
# Runs INSIDE the devnet container. Initialises a single-node simapp chain on
# first boot (state lives in the /root/.simapp volume), then starts simd.
set -eu

CHAIN_ID="${CHAIN_ID:-interchain-devnet-1}"
DENOM="${DENOM:-stake}"
HOME_DIR=/root/.simapp
KR="--keyring-backend test --home $HOME_DIR"

if [ ! -f "$HOME_DIR/config/genesis.json" ]; then
  echo "[devnet] initialising $CHAIN_ID"
  simd init devnet --chain-id "$CHAIN_ID" --default-denom "$DENOM" --home "$HOME_DIR" >/dev/null 2>&1

  # Fixed test mnemonics so addresses are stable across resets (devnet only, never use elsewhere).
  add_key() { echo "$2" | simd keys add "$1" --recover $KR >/dev/null 2>&1; }
  add_key validator "roast erosion tube soft penalty phone tribe leisure tip song basic ship eye bench claim enable glass learn notable eagle flavor mechanic icon bid"
  add_key alice "option still country long cactus abuse limit fragile dolphin control thank three large milk suffer evoke obtain include various combine shed already chicken output"
  add_key bob "material hover friend rule inject grace excess drip dolphin silly fossil eternal unveil stick educate finish baby artwork bracket cancel price advice chaos flame"
  add_key carol "side shoe dream flame gun twelve choice pioneer dog plate champion network soda either vote fog relief asthma eager strategy favorite style save business"
  add_key dave "mimic ritual style swap beauty april way inflict guard image expect filter charge orbit wool bag actor salt general runway mushroom drop soon monkey"

  for k in validator alice bob carol; do
    simd genesis add-genesis-account "$k" "1000000000000$DENOM" $KR
  done
  # dave is deliberately poor: used for the failed (insufficient funds) tx.
  simd genesis add-genesis-account dave "1000000$DENOM" $KR

  simd genesis gentx validator "100000000000$DENOM" --chain-id "$CHAIN_ID" $KR >/dev/null 2>&1
  simd genesis collect-gentxs --home "$HOME_DIR" >/dev/null 2>&1

  # Short gov periods, no downtime jailing for the (non-running) second validator.
  G="$HOME_DIR/config/genesis.json"
  jq '.app_state.gov.params.voting_period = "20s"
      | .app_state.gov.params.expedited_voting_period = "10s"
      | .app_state.gov.params.max_deposit_period = "60s"
      | .app_state.slashing.params.signed_blocks_window = "1000000"' "$G" > "$G.tmp" && mv "$G.tmp" "$G"
  simd genesis validate-genesis --home "$HOME_DIR" >/dev/null

  C="$HOME_DIR/config/config.toml"
  sed -i \
    -e 's#^laddr = "tcp://127.0.0.1:26657"#laddr = "tcp://0.0.0.0:26657"#' \
    -e 's#^cors_allowed_origins = .*#cors_allowed_origins = ["*"]#' \
    -e 's#^timeout_commit = .*#timeout_commit = "1s"#' \
    -e 's#^indexer = .*#indexer = "kv"#' \
    "$C"

  A="$HOME_DIR/config/app.toml"
  sed -i \
    -e '/^\[api\]/,/^\[/ s#^enable = .*#enable = true#' \
    -e '/^\[api\]/,/^\[/ s#^address = .*#address = "tcp://0.0.0.0:1317"#' \
    -e '/^\[api\]/,/^\[/ s#^enabled-unsafe-cors = .*#enabled-unsafe-cors = true#' \
    -e '/^\[grpc\]/,/^\[/ s#^address = .*#address = "0.0.0.0:9090"#' \
    -e 's#^minimum-gas-prices = .*#minimum-gas-prices = "0'"$DENOM"'"#' \
    "$A"

  simd config set client chain-id "$CHAIN_ID" --home "$HOME_DIR" >/dev/null 2>&1 || true
  simd config set client keyring-backend test --home "$HOME_DIR" >/dev/null 2>&1 || true
  echo "[devnet] initialised"
fi

exec simd start --home "$HOME_DIR"
