#!/usr/bin/env bash
# Builds an unsigned SyncNodeDevice.ipa on macOS (Xcode + XcodeGen). Signing happens at install time with the
# installer's own Apple ID, so no certificate or team ID lives in this repository.
#   bash packages/syncnode-v2.4/scripts/build-ios-unsigned.sh
set -euo pipefail
cd "$(dirname "$0")/../ios"
[[ "$(uname)" == Darwin ]] || { echo "需要在 macOS 上运行（Xcode）"; exit 1; }
command -v xcodebuild >/dev/null || { echo "需要 Xcode：xcode-select --install 并安装完整 Xcode"; exit 1; }
command -v xcodegen >/dev/null || { echo "需要 XcodeGen：brew install xcodegen"; exit 1; }
xcodegen generate
out="$PWD/build"
rm -rf "$out"
xcodebuild -project SyncNodeDevice.xcodeproj -target SyncNodeDevice -configuration Release -sdk iphoneos \
  SYMROOT="$out/sym" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" build
mkdir -p "$out/ipa/Payload"
cp -R "$out/sym/Release-iphoneos/SyncNodeDevice.app" "$out/ipa/Payload/"
(cd "$out/ipa" && zip -qry ../SyncNodeDevice-unsigned.ipa Payload)
(cd "$out" && shasum -a 256 SyncNodeDevice-unsigned.ipa | tee SyncNodeDevice-unsigned.ipa.sha256)
echo "输出：$out/SyncNodeDevice-unsigned.ipa"
