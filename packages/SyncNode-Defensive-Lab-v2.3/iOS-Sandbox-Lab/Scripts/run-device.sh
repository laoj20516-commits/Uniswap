#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || ! "$1" =~ ^[0-9A-Fa-f][0-9A-Fa-f-]{7,63}$ ]]; then
    printf 'Usage: bash Scripts/run-device.sh AUTHORIZED_DEVICE_UDID\n' >&2
    exit 2
fi
device=$1
cd -- "$(dirname -- "$0")/.."

if [[ "$(uname -s)" != Darwin || ! -f Config/Signing.local.xcconfig ]]; then
    printf 'A Mac with Xcode and Config/Signing.local.xcconfig are required.\n' >&2
    exit 2
fi
for tool in xcodegen xcodebuild xcrun codesign python3; do
    command -v "$tool" >/dev/null || { printf '%s is required.\n' "$tool" >&2; exit 2; }
done
python3 -B Scripts/check_sources.py
xcodegen generate --spec project.json
mkdir -p build
run="$(mktemp -d "$PWD/build/device.XXXXXXXX")"
destination="platform=iOS,id=$device"
args=(-project SyncNodeSandboxLab.xcodeproj -scheme SandboxLab -configuration Debug
      -destination "$destination" -derivedDataPath "$run/DerivedData"
      -parallel-testing-enabled NO)

printf 'Evidence directory: %s\n' "$run"
xcodebuild "${args[@]}" build-for-testing | tee "$run/build.log"
products="$run/DerivedData/Build/Products/Debug-iphoneos"
python3 -B Scripts/audit_signing.py "$products" | tee "$run/signed-entitlements.json"
for app in LabWriter LabReader LabOutside; do
    xcrun devicectl device install app --device "$device" "$products/$app.app"
done
xcodebuild "${args[@]}" -resultBundlePath "$run/SandboxLab.xcresult" test-without-building \
    | tee "$run/xctest.log"


# Export structured XCTest evidence alongside the original result bundle.
xcrun xcresulttool get test-results tests --path "$run/SandboxLab.xcresult" > "$run/xctest-tests.json"
(
    cd "$run"
    shasum -a 256 signed-entitlements.json xctest-tests.json > IOS-RECEIPTS.sha256
)
