#!/usr/bin/env bash
# Installs @pimlico/alto 0.0.21 from the committed lockfile and applies the SyncNode safe-mode v0.7
# decoding patch. Run inside WSL Ubuntu:  bash tools/alto/install-patched-alto.sh
#
# Every step is verified: patch checksum, npm integrity of the Alto tarball, pristine file hash before
# patching, patched file hashes after. Re-running on an already patched install only re-verifies.
# This patched Alto is for LOCAL validation only; it never replaces the Sepolia hosted-bundler E2E.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET="${ALTO_PATCHED_DIR:-/opt/alto-0.0.21-patched}"
NODE_DIR="${NODE_DIR:-/opt/node-v22.13.1}"
export PATH="${NODE_DIR}/bin:${PATH}"
ALTO_VERSION=0.0.21
ALTO_INTEGRITY="sha512-gLLGv56odFtd9z8Jo3yDK2ykjLsxOUqsICS8lV90C0VMVx/jSbC4lykbl5tg0tw+0g1CaxfaRjfkfGFbzNf63A=="
PATCH_FILE="${HERE}/patches/alto-0.0.21-safe-validator-v07.patch"
SUMS="${HERE}/SHA256SUMS"
REL=esm/rpc/validation

fail() { echo "INSTALL REFUSED: $*" >&2; exit 1; }
# An empty value on either side is a refusal, never an "equal" match.
sum_of() {
  local value
  value="$(awk -v kind="$1" -v file="$2" '$2 == kind && $3 == file { print $1 }' "${SUMS}")"
  [[ "${value}" =~ ^[0-9a-f]{64}$ ]] || fail "no ${1} checksum for ${2} in SHA256SUMS"
  echo "${value}"
}
hash_of() {
  [ -f "$1" ] || fail "missing file $1"
  sha256sum "$1" | cut -d' ' -f1
}

[ -f "${SUMS}" ] || fail "missing ${SUMS}"
command -v patch >/dev/null || (apt-get update -qq && apt-get install -y -qq patch >/dev/null)
[ "$(hash_of "${PATCH_FILE}")" = "$(sum_of patch patches/alto-0.0.21-safe-validator-v07.patch)" ] ||
  fail "patch file checksum does not match SHA256SUMS"

mkdir -p "${TARGET}"
cp "${HERE}/package.json" "${HERE}/package-lock.json" "${TARGET}/"
(cd "${TARGET}" && npm ci --ignore-scripts --no-audit --no-fund >/dev/null)

ALTO_DIR="${TARGET}/node_modules/@pimlico/alto"
version="$(node -e "console.log(require('${ALTO_DIR}/package.json').version)")"
integrity="$(node -e "console.log(require('${TARGET}/package-lock.json').packages['node_modules/@pimlico/alto'].integrity)")"
[ "${version}" = "${ALTO_VERSION}" ] || fail "installed Alto ${version}, expected ${ALTO_VERSION}"
[ "${integrity}" = "${ALTO_INTEGRITY}" ] || fail "lockfile integrity ${integrity} is not the pinned one"

safe_validator="$(hash_of "${ALTO_DIR}/${REL}/SafeValidator.js")"
if [ "${safe_validator}" = "$(sum_of original ${REL}/SafeValidator.js)" ]; then
  [ ! -e "${ALTO_DIR}/${REL}/decodeTracedValidationResultV07.js" ] || fail "pristine install already has the decoder file"
  (cd "${ALTO_DIR}" && patch -p1 --forward --batch --no-backup-if-mismatch < "${PATCH_FILE}")
elif [ "${safe_validator}" != "$(sum_of patched ${REL}/SafeValidator.js)" ]; then
  fail "SafeValidator.js is neither the pristine ${ALTO_VERSION} file nor the patched one"
fi

for file in "${REL}/SafeValidator.js" "${REL}/decodeTracedValidationResultV07.js"; do
  [ "$(hash_of "${ALTO_DIR}/${file}")" = "$(sum_of patched "${file}")" ] ||
    fail "${file} does not match its patched checksum"
done
echo "patched Alto ${ALTO_VERSION} ready at ${ALTO_DIR} (integrity and patch checksums verified)"
