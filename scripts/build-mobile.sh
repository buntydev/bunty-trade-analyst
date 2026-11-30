#!/usr/bin/env bash
# Static phone build. Talks to public Hyperliquid and Lighter APIs. No app server.
set -euo pipefail
cd "$(dirname "$0")/.."
hide="$(mktemp -d)"
api="src/app/api"
cleanup() {
  if [ -d "$hide/api" ] && [ ! -d "$api" ]; then
    mv "$hide/api" "$api"
  fi
}
trap cleanup EXIT
mv "$api" "$hide/api"
NEXT_PUBLIC_DIRECT=1 MOBILE_BUILD=1 npx next build
echo "Static app is in out/"
