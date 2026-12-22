#!/usr/bin/env bash
# R5.37 Mac / wireless navigation — correct host-side boot (run ON macOS).
# Windows V2.4:8443 + V2.5:8785 must already be up (start-stack-windows.ps1).
#
#   chmod +x packages/syncnode-v2.4/scripts/start-r537-mac-nav.sh
#   export R537_ORIGIN=https://syncnode.tail99c1b6.ts.net:8443
#   export R537_UDID=<udid>
#   export R537_IOS_VERSION=26.2
#   ./packages/syncnode-v2.4/scripts/start-r537-mac-nav.sh
#
# Steps: doctor → ensure Appium :4723 → mac-wireless-host poll/nav.
# Does NOT replace Apple pairing / RemoteXPC G1 evidence / PWA clipboard path.

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
PKG="$ROOT/packages/syncnode-v2.4"
ORIGIN="${R537_ORIGIN:-https://syncnode.tail99c1b6.ts.net:8443}"
HUB="${APPIUM_HUB:-http://127.0.0.1:4723}"
EVIDENCE="${R537_EVIDENCE_DIR:-$HOME/SyncNodeEvidence/R537}"
mkdir -p "$EVIDENCE"

echo "== R5.37 Mac nav boot =="
echo "origin=$ORIGIN hub=$HUB"
echo "repo=$ROOT"

bash "$PKG/scripts/r537-mac-wireless-bootstrap.sh" || true

if ! curl -sf "$HUB/status" >/dev/null 2>&1; then
  echo "Starting Appium on :4723 (Mac)..."
  nohup appium --address 127.0.0.1 --port 4723 --base-path / --log-timestamp \
    >"$EVIDENCE/appium-mac.out.log" 2>"$EVIDENCE/appium-mac.err.log" &
  echo $! >"$EVIDENCE/appium-mac.pid"
  for i in $(seq 1 40); do
    if curl -sf "$HUB/status" >/dev/null 2>&1; then
      echo "APPIUM_OK t=$i"
      break
    fi
    sleep 1
  done
fi

if ! curl -sf "$HUB/status" >/dev/null 2>&1; then
  echo '{"ok":false,"code":"APPIUM_DOWN","hint":"Install Appium + xcuitest on Mac; see r537-mac-wireless-bootstrap.sh"}'
  exit 12
fi

if [[ -z "${R537_UDID:-}" ]]; then
  echo '{"ok":false,"code":"R537_UDID","hint":"export R537_UDID from Xcode Connected / Network device"}'
  exit 11
fi

export R537_ORIGIN="$ORIGIN"
export APPIUM_HUB="$HUB"
export R537_EVIDENCE_DIR="$EVIDENCE"
exec node "$PKG/scripts/r537-mac-wireless-host.mjs"
