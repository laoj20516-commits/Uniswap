#!/bin/sh
set -eu
stage="$1"
lab="$stage/syncnode-ms04.2KF5UF"
source=/mnt/d/my-uniswap-interface-main/packages/syncnode-v2.4
test -d "$lab/browsers-shell"
for link in "$lab"/node_modules/*; do
  test -L "$link" || continue
  target="$(readlink "$link")"
  case "$target" in
    /candidate/node_modules/*) ln -sfn "$stage/node_modules/${target#/candidate/node_modules/}" "$link" ;;
    /tmp/syncnode-ms04.2KF5UF/*) ln -sfn "$lab/${target#/tmp/syncnode-ms04.2KF5UF/}" "$link" ;;
  esac
done
set -- test-v25/authentication-concurrency.test.mjs test-v25/public-passkey-gateway.test.mjs test-v25/unified-authentication.test.mjs test-v25/tron-wallet-rc2-browser.test.mjs
for file in server/unified-authentication.mjs server/public-passkey-gateway.mjs "$@"; do
  cmp "$source/$file" "$lab/syncnode-v2.4/$file"
done
export PLAYWRIGHT_BROWSERS_PATH="$lab/browsers-shell"
export LD_LIBRARY_PATH="$stage/ms04-browser-libs/usr/lib/x86_64-linux-gnu:$stage/ms04-browser-libs/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
cd "$lab/syncnode-v2.4"
/opt/node-v22.13.1/bin/node --test --test-concurrency=1 "$@"
