#!/usr/bin/env bash
# Build ABSNet-branded OpenWrt firmware for Nokia G-2425G from the local checkouts.
# Run inside Docker (Dockerfile.build) or on Ubuntu 24.04 / WSL2.
#
# Usage inside container:
#   bash /work/build-absnet.sh
#
# Optional env vars:
#   RELEASE=absnet-v2026.12.57   (default; use vYYYY.M.N only for signed ABSNet releases)
#   JOBS=$(nproc)                (parallel make jobs)
#   OPENWRT_DIR=/build/openwrt   (keep OpenWrt build tree on a fast Linux volume)
set -euo pipefail

WORK_DIR=$(cd "$(dirname "$0")" && pwd)
MAIN_DIR="$WORK_DIR/DTTOS-wrt-main"
CORTEX_DIR="$WORK_DIR/luci-cortex"
DEVICE_DIR="$WORK_DIR/g2425g-openwrt/device"
DIST_DIR="$WORK_DIR/dist"

export RELEASE="${RELEASE:-absnet-v2026.12.57}"
export FLAVOUR="${FLAVOUR:-release}"
export CCACHE="${CCACHE:-1}"
export OPENWRT_DIR="${OPENWRT_DIR:-/build/openwrt}"
export DIST="$DIST_DIR"
export DEVICE_DIR

mkdir -p "$DIST_DIR" "$(dirname "$OPENWRT_DIR")"

# Ensure git trusts mounted repos inside Docker
git config --global --add safe.directory "$MAIN_DIR"
git config --global --add safe.directory "$CORTEX_DIR"
git config --global --add safe.directory "$WORK_DIR/g2425g-openwrt"

# Commit or snapshot local ABSNet changes in luci-cortex? ci/build.sh uses
# configs/feeds.conf with src-git-full cortex <url>^<commit>, so we point
# a temporary copy of feeds.conf at the local luci-cortex HEAD commit.
if ! git -C "$CORTEX_DIR" diff --quiet || ! git -C "$CORTEX_DIR" diff --cached --quiet || [ -n "$(git -C "$CORTEX_DIR" ls-files --others --exclude-standard)" ]; then
  echo "ERROR: $CORTEX_DIR has uncommitted changes." >&2
  echo "Commit them on the 'absnet' branch first so feeds.conf can pin that commit." >&2
  echo "Example: git -C \"$CORTEX_DIR\" add -A && git -C \"$CORTEX_DIR\" commit -m 'ABSNet branding and defaults'" >&2
  exit 1
fi
CORTEX_SHA=$(git -C "$CORTEX_DIR" rev-parse HEAD)

FEEDS_BAK=$(mktemp)
cp "$MAIN_DIR/configs/feeds.conf" "$FEEDS_BAK"
cleanup() {
  cp "$FEEDS_BAK" "$MAIN_DIR/configs/feeds.conf"
  rm -f "$FEEDS_BAK"
}
trap cleanup EXIT

sed -i "s|^src-git-full cortex .*|src-git-full cortex file://$CORTEX_DIR^$CORTEX_SHA|" "$MAIN_DIR/configs/feeds.conf"

echo "=== Building ABSNet Firmware ==="
echo "  RELEASE     : $RELEASE"
echo "  CORTEX_SHA  : $CORTEX_SHA (local $CORTEX_DIR)"
echo "  OPENWRT_DIR : $OPENWRT_DIR"
echo "  DIST        : $DIST_DIR"
echo "  JOBS        : ${JOBS:-$(nproc)}"

exec "$MAIN_DIR/ci/build.sh" prepare build bundle
