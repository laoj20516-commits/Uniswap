#!/bin/bash
REPOS=(
  "sdk-core"
  "v3-sdk"
  "v2-sdk"
  "v2-core"
  "v3-core"
  "v3-periphery"
  "universal-router"
  "permit2"
  "token-lists"
)
for repo in "${REPOS[@]}"; do
  echo "↘️  Cloning and forking $repo ..."
  gh repo fork Uniswap/$repo --clone=true --remote=true
done
