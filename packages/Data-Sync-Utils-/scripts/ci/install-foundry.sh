#!/usr/bin/env bash
# Resilient Foundry install for CI (retries + attestation skip fallback).
# Usage: FOUNDRY_VERSION=v1.3.6 bash scripts/ci/install-foundry.sh
set -euo pipefail

VERSION="${FOUNDRY_VERSION:-v1.3.6}"
MAX_ATTEMPTS="${FOUNDRY_INSTALL_ATTEMPTS:-5}"

# foundryup-init may install to either path depending on version/platform.
FOUNDRY_BIN_CANDIDATES=(
  "${HOME}/.config/.foundry/bin"
  "${XDG_CONFIG_HOME:-${HOME}/.config}/.foundry/bin"
  "${HOME}/.foundry/bin"
)

refresh_foundry_path() {
  local dir
  for dir in "${FOUNDRY_BIN_CANDIDATES[@]}"; do
    if [ -d "${dir}" ]; then
      export PATH="${dir}:${PATH}"
      if [ -n "${GITHUB_PATH:-}" ]; then
        echo "${dir}" >> "${GITHUB_PATH}"
      fi
    fi
  done
}

resolve_foundryup() {
  refresh_foundry_path
  if command -v foundryup >/dev/null 2>&1; then
    command -v foundryup
    return 0
  fi
  local dir candidate
  for dir in "${FOUNDRY_BIN_CANDIDATES[@]}"; do
    candidate="${dir}/foundryup"
    if [ -x "${candidate}" ]; then
      echo "${candidate}"
      return 0
    fi
  done
  return 1
}

run_foundryup() {
  local bin
  bin="$(resolve_foundryup)" || return 127
  "${bin}" "$@"
}

refresh_foundry_path

if ! resolve_foundryup >/dev/null 2>&1; then
  echo "Installing foundryup..."
  curl --fail --location --silent --show-error --retry 5 --retry-delay 2 \
    https://foundry.paradigm.xyz | bash
  refresh_foundry_path
fi

FOUNDRYUP_BIN="$(resolve_foundryup)" || {
  echo "foundryup not found after install. Checked:"
  printf '  %s\n' "${FOUNDRY_BIN_CANDIDATES[@]}"
  ls -la "${HOME}/.config/.foundry/bin" 2>/dev/null || true
  ls -la "${HOME}/.foundry/bin" 2>/dev/null || true
  exit 127
}
echo "Using foundryup at ${FOUNDRYUP_BIN}"

echo "Installing Foundry ${VERSION} (up to ${MAX_ATTEMPTS} attempts)..."
attempt=1
while (( attempt <= MAX_ATTEMPTS )); do
  echo "::group::foundryup attempt ${attempt}/${MAX_ATTEMPTS}"
  if run_foundryup --install "${VERSION}"; then
    echo "::endgroup::"
    refresh_foundry_path
    forge --version
    cast --version
    echo "Foundry ${VERSION} installed."
    exit 0
  fi
  status=$?
  echo "::endgroup::"
  echo "foundryup failed (exit ${status}) on attempt ${attempt}"
  if (( attempt == MAX_ATTEMPTS )); then
    break
  fi
  sleep $(( attempt * 5 ))
  attempt=$(( attempt + 1 ))
done

echo "::warning::Normal foundryup failed (often GitHub 504 on attestation). Retrying with --force."
run_foundryup --install "${VERSION}" --force
refresh_foundry_path
forge --version
cast --version
echo "Foundry ${VERSION} installed via --force fallback."
