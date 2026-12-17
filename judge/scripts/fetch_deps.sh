#!/bin/bash
# Fetches the judge's C++ dependencies into judge/dependencies at pinned
# versions (the judge Dockerfile and CMakeLists expect them there).
set -euo pipefail

DEPS_DIR="$(cd "$(dirname "$0")/.." && pwd)/dependencies"
HIREDIS_VERSION=v1.4.0
JSON_VERSION=v3.12.0

mkdir -p "$DEPS_DIR"

if [ ! -d "$DEPS_DIR/json/.git" ]; then
  echo "Fetching nlohmann/json $JSON_VERSION..."
  git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$JSON_VERSION" https://github.com/nlohmann/json.git "$DEPS_DIR/json"
else
  echo "nlohmann/json already present."
fi

if [ ! -d "$DEPS_DIR/hiredis/.git" ]; then
  echo "Fetching hiredis $HIREDIS_VERSION..."
  git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$HIREDIS_VERSION" https://github.com/redis/hiredis.git "$DEPS_DIR/hiredis"
else
  echo "hiredis already present."
fi

# For building the judge outside Docker (the Dockerfile builds hiredis itself).
if [ "${1:-}" = "--build-hiredis" ] && [ ! -f "$DEPS_DIR/hiredis/lib/libhiredis.a" ]; then
  make -C "$DEPS_DIR/hiredis" --quiet
  make -C "$DEPS_DIR/hiredis" --quiet install PREFIX="$DEPS_DIR/hiredis"
fi
