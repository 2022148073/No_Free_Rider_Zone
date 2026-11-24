#!/usr/bin/env bash
# devnet 배포. 소유자: D — main 기준으로 D만 실행한다.
# 업그레이드 권한 = 현재 solana CLI 지갑 (~/.config/solana/id.json).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if [[ "$(git -C "$ROOT" rev-parse --abbrev-ref HEAD)" != "main" ]]; then
  echo "main 브랜치에서만 배포한다." >&2
  exit 1
fi

"$ROOT/scripts/build-program.sh"
cd "$ROOT/anchor"
anchor deploy --provider.cluster devnet

echo
echo "배포 완료. 프로그램 ID:"
anchor keys list
echo "ID가 바뀌었다면 Anchor.toml, lib.rs(declare_id!), frontend/.env.example을 갱신하는 PR을 올린다."
