#!/usr/bin/env bash
# 프로그램 빌드 후 IDL을 프런트로 복사한다. 소유자: A
set -euo pipefail
cd "$(dirname "$0")/../anchor"

anchor build
"$(dirname "$0")/sync-idl.sh"
ls -lh target/deploy/no_free_rider.so
