#!/usr/bin/env bash
# Start the single-node local devnet (idempotent).
set -euo pipefail
source "$(cd "$(dirname "$0")" && pwd)/common.sh"

if [ "$($DOCKER inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null || true)" = "true" ]; then
  echo "devnet already running (container $CONTAINER). RPC $RPC"
  exit 0
fi
# Stopped-but-present container: just start it again (state is in the volume).
if $DOCKER inspect "$CONTAINER" >/dev/null 2>&1; then
  echo "restarting existing container $CONTAINER"
  $DOCKER start "$CONTAINER" >/dev/null
else
  if ! $DOCKER image inspect "$IMAGE" >/dev/null 2>&1; then
    echo "pulling $IMAGE"
    if ! $DOCKER pull "$IMAGE"; then
      echo "docker pull failed; falling back to fetch-image.py (registry API + docker load)"
      arch="$(uname -m)"; [ "$arch" = "x86_64" ] && arch=amd64; [ "$arch" = "aarch64" ] && arch=arm64
      DOCKER="$DOCKER" python3 "$DEVNET_DIR/fetch-image.py" "$IMAGE" "$arch"
    fi
  fi
  $DOCKER run -d --name "$CONTAINER" \
    -e CHAIN_ID="$CHAIN_ID" -e DENOM="$DENOM" \
    -v "$VOLUME":/root/.simapp \
    -v "$DEVNET_DIR/entrypoint.sh":/devnet/entrypoint.sh:ro \
    -p 26657:26657 -p 1317:1317 -p 9090:9090 \
    --entrypoint sh "$IMAGE" /devnet/entrypoint.sh >/dev/null
fi

echo -n "waiting for blocks"
for _ in $(seq 1 90); do
  h="$(curl -s --max-time 2 "$RPC/status" 2>/dev/null | sed -n 's/.*"latest_block_height":"\([0-9]*\)".*/\1/p' || true)"
  if [ -n "$h" ] && [ "$h" -ge 2 ]; then
    echo; echo "devnet up: chain-id $CHAIN_ID, height $h"
    echo "  RPC  $RPC   REST http://localhost:1317   gRPC localhost:9090"
    exit 0
  fi
  echo -n "."; sleep 1
done
echo; echo "devnet did not produce blocks in time; logs:" >&2
$DOCKER logs --tail 50 "$CONTAINER" >&2
exit 1
