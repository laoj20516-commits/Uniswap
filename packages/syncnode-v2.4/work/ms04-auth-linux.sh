#!/bin/sh
set -eu
lab="$(mktemp -d /tmp/syncnode-ms04.XXXXXX)"
mkdir -p "$lab/syncnode-v2.4/automation" "$lab/syncnode-v2.4/web" "$lab/sync-node-tron" "$lab/node_modules"
cp -r /source/syncnode-v2.4/server /source/syncnode-v2.4/test-v25 /source/syncnode-v2.4/certs "$lab/syncnode-v2.4/"
cp -r /source/syncnode-v2.4/web/v25 /source/syncnode-v2.4/web/public-passkey "$lab/syncnode-v2.4/web/"
cp -r /source/syncnode-v2.4/automation/r565 /source/syncnode-v2.4/automation/r566 "$lab/syncnode-v2.4/automation/"
mkdir -p "$lab/syncnode-v2.4/automation/universal-wallet-launcher"
cp /source/syncnode-v2.4/automation/universal-wallet-launcher/integration.mjs "$lab/syncnode-v2.4/automation/universal-wallet-launcher/"
mkdir -p "$lab/syncnode-v2.4/root-lab/wallet-research/r559/src"
cp /source/syncnode-v2.4/root-lab/wallet-research/r559/src/core.mjs "$lab/syncnode-v2.4/root-lab/wallet-research/r559/src/"
cp -r /source/sync-node-tron/scripts "$lab/sync-node-tron/"
cp /source/sync-node-tron/package.json "$lab/sync-node-tron/"
for pkg in /candidate/node_modules/*; do ln -s "$pkg" "$lab/node_modules/"; done
npm install --prefix "$lab/extras" --ignore-scripts --no-audit --no-fund playwright@1.49.1 @playwright/test@1.49.1 @simplewebauthn/server@13.1.0
ln -s "$lab/extras/node_modules/playwright" "$lab/node_modules/playwright"
ln -s "$lab/extras/node_modules/@simplewebauthn" "$lab/node_modules/@simplewebauthn"
ln -s "$lab/extras/node_modules/@playwright" "$lab/node_modules/@playwright"
cd "$lab/syncnode-v2.4"
node --test --test-concurrency=1 test-v25/authentication-concurrency.test.mjs test-v25/public-passkey-gateway.test.mjs
if [ "${MS04_BROWSER:-0}" = 1 ]; then
  if ! command -v openssl >/dev/null 2>&1; then
    apt-get update
    apt-get install -y --no-install-recommends openssl
  fi
  export PLAYWRIGHT_BROWSERS_PATH="$lab/browsers"
  export PLAYWRIGHT_DOWNLOAD_CONNECTION_TIMEOUT="${PLAYWRIGHT_DOWNLOAD_CONNECTION_TIMEOUT:-180000}"
  node "$lab/extras/node_modules/playwright/cli.js" install --with-deps --only-shell chromium
  node --test --test-concurrency=1 test-v25/unified-authentication.test.mjs test-v25/tron-wallet-rc2-browser.test.mjs
fi
