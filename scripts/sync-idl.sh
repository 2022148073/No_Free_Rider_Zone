#!/usr/bin/env bash
# anchor build 산출물(IDL, TS 타입)을 frontend/src/lib/solana/idl/로 복사한다. 소유자: A
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/anchor/target"
DST="$ROOT/frontend/src/lib/solana/idl"

cp "$SRC/idl/no_free_rider.json" "$DST/no_free_rider.json"
cp "$SRC/types/no_free_rider.ts" "$DST/no_free_rider.ts"
echo "IDL synced → $DST"
