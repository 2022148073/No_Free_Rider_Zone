#!/usr/bin/env bash
# Copies the anchor build output (IDL, TS types) to frontend/src/lib/solana/idl/. Owner: A
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/anchor/target"
DST="$ROOT/frontend/src/lib/solana/idl"

cp "$SRC/idl/no_free_rider.json" "$DST/no_free_rider.json"
cp "$SRC/types/no_free_rider.ts" "$DST/no_free_rider.ts"
echo "IDL synced → $DST"
