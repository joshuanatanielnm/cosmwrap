#!/usr/bin/env bash
# Stop and remove the devnet container and its data volume (full reset).
set -euo pipefail
source "$(cd "$(dirname "$0")" && pwd)/common.sh"
if $DOCKER inspect "$CONTAINER" >/dev/null 2>&1; then
  $DOCKER rm -f "$CONTAINER" >/dev/null && echo "removed container $CONTAINER"
else
  echo "no container $CONTAINER"
fi
if $DOCKER volume inspect "$VOLUME" >/dev/null 2>&1; then
  $DOCKER volume rm "$VOLUME" >/dev/null && echo "removed volume $VOLUME"
else
  echo "no volume $VOLUME"
fi
