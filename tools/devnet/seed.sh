#!/usr/bin/env bash
# Broadcast a set of diverse, real txs to the running devnet and record them in
# tools/devnet/txs.json as [{hash, label, height, code}].
# Run on a FRESH devnet (./stop.sh && ./start.sh && ./seed.sh): labels assume
# initial state (e.g. validator-2 does not exist yet, proposal ids start at 1).
set -euo pipefail
source "$(cd "$(dirname "$0")" && pwd)/common.sh"

OUT="$DEVNET_DIR/txs.json"
curl -s --max-time 3 "$RPC/status" >/dev/null || { echo "devnet not reachable at $RPC; run ./start.sh first" >&2; exit 1; }
TMP="$(mktemp)"; trap 'rm -f "$TMP"' EXIT
echo "[" > "$TMP"; FIRST=1

sx() { $DOCKER exec "$CONTAINER" sh -c "$1"; }
addr() { sx "simd keys show $1 -a --keyring-backend test"; }
FLAGS="--keyring-backend test --chain-id $CHAIN_ID --yes --output json --fees 5000$DENOM"

# wait_tx HASH LABEL [EXPECT]: wait until the tx is in a block, verify via RPC, append to txs.json.
# EXPECT: "ok" (code must be 0) or "fail" (code must be non-zero).
wait_tx() {
  local hash="$1" label="$2" expect="${3:-ok}" res=""
  for _ in $(seq 1 30); do
    res="$(curl -s --max-time 3 "$RPC/tx?hash=0x$hash")"
    if echo "$res" | jq -e '.result.height' >/dev/null 2>&1; then break; fi
    res=""; sleep 1
  done
  [ -n "$res" ] || { echo "!! $label: $hash not found via RPC" >&2; exit 1; }
  local height code
  height="$(echo "$res" | jq -r '.result.height')"
  code="$(echo "$res" | jq -r '.result.tx_result.code')"
  if [ "$expect" = ok ] && [ "$code" != 0 ]; then
    echo "!! $label: unexpected code $code: $(echo "$res" | jq -r .result.tx_result.log)" >&2; exit 1
  fi
  if [ "$expect" = fail ] && [ "$code" = 0 ]; then
    echo "!! $label: expected failure but code 0" >&2; exit 1
  fi
  printf '%-40s height %-5s code %-2s %s\n' "$label" "$height" "$code" "$hash"
  [ $FIRST = 1 ] || echo "," >> "$TMP"; FIRST=0
  jq -n --arg h "$hash" --arg l "$label" --argjson he "$height" --argjson c "$code" \
    '{hash:$h,label:$l,height:$he,code:$c}' >> "$TMP"
}

# tx LABEL EXPECT "simd tx ... args": broadcast (sync), check CheckTx, then wait_tx.
tx() {
  local label="$1" expect="$2" cmd="$3" out hash code
  out="$(sx "simd tx $cmd $FLAGS" 2>&1 | grep -E '^\{' | tail -1)"
  hash="$(echo "$out" | jq -r '.txhash // empty' 2>/dev/null || true)"
  code="$(echo "$out" | jq -r '.code // 0' 2>/dev/null || echo 1)"
  if [ -z "$hash" ] || [ "$code" != 0 ]; then
    echo "!! $label: broadcast failed: $out" >&2; exit 1
  fi
  wait_tx "$hash" "$label" "$expect"
}

# Sign + broadcast an unsigned tx JSON already written to $1 inside the container.
sign_broadcast() {
  local label="$1" file="$2" from="$3" out hash
  sx "simd tx sign $file --from $from --keyring-backend test --chain-id $CHAIN_ID --output-document $file.signed >/dev/null 2>&1"
  out="$(sx "simd tx broadcast $file.signed --output json" | grep -E '^\{' | tail -1)"
  hash="$(echo "$out" | jq -r '.txhash')"
  [ "$(echo "$out" | jq -r '.code')" = 0 ] || { echo "!! $label: $out" >&2; exit 1; }
  wait_tx "$hash" "$label" ok
}

ALICE="$(addr alice)"; BOB="$(addr bob)"; CAROL="$(addr carol)"; DAVE="$(addr dave)"
VAL1="$(sx 'simd keys show validator --bech val -a --keyring-backend test')"
VAL2="$(sx 'simd keys show bob --bech val -a --keyring-backend test')"
GOV="$(sx "simd q auth module-account gov -o json" | jq -r '.account.value.address')"

echo "== bank"
tx bank-send ok "bank send alice $BOB 1000000$DENOM --from alice"
tx bank-send-with-memo ok "bank send alice $CAROL 2500$DENOM --from alice --note 'interchain-studio devnet: hello from alice'"
tx bank-multi-send ok "bank multi-send alice $BOB $CAROL $DAVE 777$DENOM --from alice"

echo "== multi-message (send + send + delegate in one tx)"
sx "simd tx bank send alice $BOB 111$DENOM --generate-only --chain-id $CHAIN_ID --keyring-backend test --fees 5000$DENOM > /tmp/m1.json
    simd tx bank send alice $CAROL 222$DENOM --generate-only --chain-id $CHAIN_ID --keyring-backend test > /tmp/m2.json
    simd tx staking delegate $VAL1 333$DENOM --from alice --generate-only --chain-id $CHAIN_ID --keyring-backend test > /tmp/m3.json
    jq -s '.[0].body.messages = (.[0].body.messages + .[1].body.messages + .[2].body.messages) | .[0].auth_info.fee.gas_limit = \"400000\" | .[0]' /tmp/m1.json /tmp/m2.json /tmp/m3.json > /tmp/multi.json"
sign_broadcast multi-msg-send-send-delegate /tmp/multi.json alice

echo "== staking"
sx "rm -rf /tmp/v2 && simd init v2 --home /tmp/v2 >/dev/null 2>&1
    PK=\$(simd comet show-validator --home /tmp/v2)
    cat > /tmp/validator.json <<JSON
{\"pubkey\": \$PK, \"amount\": \"5000000$DENOM\", \"moniker\": \"devnet-validator-2\", \"identity\": \"\", \"website\": \"https://example.com\", \"security\": \"\", \"details\": \"second (offline) validator for redelegation fixtures\", \"commission-rate\": \"0.05\", \"commission-max-rate\": \"0.2\", \"commission-max-change-rate\": \"0.01\", \"min-self-delegation\": \"1\"}
JSON"
tx staking-create-validator ok "staking create-validator /tmp/validator.json --from bob --gas 300000"
tx staking-delegate ok "staking delegate $VAL1 50000000$DENOM --from alice"
tx staking-delegate-validator-2 ok "staking delegate $VAL2 3000000$DENOM --from carol"
tx staking-redelegate ok "staking redelegate $VAL1 $VAL2 1000000$DENOM --from alice --gas 400000"
tx staking-undelegate ok "staking unbond $VAL1 2000000$DENOM --from alice --gas 300000"
tx staking-edit-validator ok "staking edit-validator --details 'edited by seed.sh' --from bob"

echo "== distribution"
tx distribution-withdraw-rewards ok "distribution withdraw-rewards $VAL1 --from alice --gas 300000"
tx distribution-withdraw-rewards-commission ok "distribution withdraw-rewards $VAL1 --commission --from validator --gas 300000"
tx distribution-withdraw-all-rewards ok "distribution withdraw-all-rewards --from alice --gas 400000"
tx distribution-set-withdraw-addr ok "distribution set-withdraw-addr $CAROL --from bob"

echo "== authz"
tx authz-grant-send ok "authz grant $BOB send --spend-limit 5000000$DENOM --from alice"
tx authz-grant-generic-delegate ok "authz grant $BOB generic --msg-type /cosmos.staking.v1beta1.MsgDelegate --from alice"
sx "simd tx bank send $ALICE $CAROL 4321$DENOM --generate-only --chain-id $CHAIN_ID > /tmp/authz-inner.json"
tx authz-exec-nested-send ok "authz exec /tmp/authz-inner.json --from bob --gas 300000"
tx authz-revoke ok "authz revoke $BOB /cosmos.staking.v1beta1.MsgDelegate --from alice"

echo "== feegrant"
tx feegrant-grant ok "feegrant grant alice $CAROL --spend-limit 1000000$DENOM --from alice"
tx bank-send-with-fee-granter ok "bank send carol $DAVE 1234$DENOM --from carol --fee-granter $ALICE"

echo "== gov"
sx "cat > /tmp/proposal.json <<JSON
{\"messages\": [{\"@type\": \"/cosmos.bank.v1beta1.MsgSend\", \"from_address\": \"$GOV\", \"to_address\": \"$ALICE\", \"amount\": [{\"denom\": \"$DENOM\", \"amount\": \"1\"}]}],
 \"metadata\": \"ipfs://CID\", \"deposit\": \"1000000$DENOM\", \"title\": \"Devnet test proposal\", \"summary\": \"Send 1$DENOM from the gov module to alice (decoder fixture).\", \"expedited\": false}
JSON"
tx gov-submit-proposal-msg-send ok "gov submit-proposal /tmp/proposal.json --from alice --gas 400000"
PID="$(sx "simd q gov proposals -o json" | jq -r '.proposals[-1].id')"
tx gov-deposit ok "gov deposit $PID 10000000$DENOM --from bob --gas 300000"
tx gov-vote-yes ok "gov vote $PID yes --from validator --gas 300000"
tx gov-weighted-vote ok "gov weighted-vote $PID yes=0.6,abstain=0.4 --from alice --gas 300000"

echo "== failed tx (lands in a block with non-zero code)"
tx bank-send-insufficient-funds-failed fail "bank send dave $ALICE 999999999$DENOM --from dave --gas 200000"

echo "]" >> "$TMP"
jq . "$TMP" > "$OUT"
echo "wrote $(jq length "$OUT") txs to $OUT"
