#!/usr/bin/env bash
# Builds the program and copies the IDL to the frontend. Owner: A
set -euo pipefail
cd "$(dirname "$0")/../anchor"

anchor build
"$(dirname "$0")/sync-idl.sh"
ls -lh target/deploy/no_free_rider.so
