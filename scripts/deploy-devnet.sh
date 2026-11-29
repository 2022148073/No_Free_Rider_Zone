#!/usr/bin/env bash
# Devnet deployment. Owner: D — run only from main, by D.
# Upgrade authority = the current Solana CLI wallet (~/.config/solana/id.json).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if [[ "$(git -C "$ROOT" rev-parse --abbrev-ref HEAD)" != "main" ]]; then
  echo "Deploy only from the main branch." >&2
  exit 1
fi

"$ROOT/scripts/build-program.sh"
cd "$ROOT/anchor"
anchor deploy --provider.cluster devnet

echo
echo "Deployed. Program ID:"
anchor keys list
echo "If the ID changed, open a PR updating Anchor.toml, lib.rs (declare_id!) and frontend/.env.example."
