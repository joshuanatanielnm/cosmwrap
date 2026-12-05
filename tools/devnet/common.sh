# Shared settings for the devnet scripts (sourced, not executed).
IMAGE="${DEVNET_IMAGE:-ghcr.io/cosmos/simapp:0.53.4}"
CONTAINER="${DEVNET_CONTAINER:-interchain-devnet}"
VOLUME="${DEVNET_VOLUME:-interchain-devnet-data}"
CHAIN_ID="${DEVNET_CHAIN_ID:-interchain-devnet-1}"
DENOM="${DEVNET_DENOM:-stake}"
RPC="${DEVNET_RPC:-http://localhost:26657}"
DOCKER="${DOCKER:-docker}"
DEVNET_DIR="$(cd "$(dirname "$0")" && pwd)"
