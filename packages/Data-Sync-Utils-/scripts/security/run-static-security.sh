#!/usr/bin/env bash

set -uo pipefail

report_dir="${SECURITY_REPORT_DIR:-security-reports}"
mkdir -p "$report_dir"
# Pinned Aderyn / Halmos from `yarn security:tools` (scripts/security/install-audit-tools.cjs).
export PATH="$PWD/tools/bin:$PATH"

echo "::group::Preflight compile"
if command -v forge >/dev/null 2>&1; then
  if forge build; then
    forge_status=0
  else
    forge_status=$?
  fi
else
  echo "forge is not installed; Slither will fail to compile this Foundry project."
  forge_status=127
fi
echo "::endgroup::"

echo "::group::Slither"
if slither . \
  --config-file slither.config.json \
  --json "$report_dir/slither.json" \
  --sarif "$report_dir/slither.sarif"; then
  slither_status=0
else
  slither_status=$?
fi
echo "::endgroup::"

echo "::group::Semgrep"
if semgrep scan \
  --config .semgrep.yml \
  --error \
  --metrics=off \
  --disable-version-check \
  --json-output "$report_dir/semgrep.json" \
  --sarif-output "$report_dir/semgrep.sarif"; then
  semgrep_status=0
else
  semgrep_status=$?
fi
echo "::endgroup::"

echo "::group::Aderyn"
# Scope and suppressions live in aderyn.toml / `aderyn-ignore-next-line`.
if aderyn . --output "$report_dir/aderyn.json" --skip-update-check \
  && aderyn . --output "$report_dir/aderyn.sarif" --skip-update-check \
  && node scripts/security/check-aderyn-report.cjs "$report_dir/aderyn.json"; then
  aderyn_status=0
else
  aderyn_status=$?
fi
echo "::endgroup::"

echo "::group::Halmos"
# Bounds come from halmos.toml; timeouts and all-revert paths fail the run.
if halmos --no-status --json-output "$report_dir/halmos.json"; then
  halmos_status=0
else
  halmos_status=$?
fi
echo "::endgroup::"

echo "::group::Gitleaks JSON"
if gitleaks git \
  --config .gitleaks.toml \
  --gitleaks-ignore-path .gitleaksignore \
  --redact=100 \
  --report-format json \
  --report-path "$report_dir/gitleaks.json"; then
  gitleaks_json_status=0
else
  gitleaks_json_status=$?
fi
echo "::endgroup::"

echo "::group::Gitleaks SARIF"
if gitleaks git \
  --config .gitleaks.toml \
  --gitleaks-ignore-path .gitleaksignore \
  --redact=100 \
  --report-format sarif \
  --report-path "$report_dir/gitleaks.sarif"; then
  gitleaks_sarif_status=0
else
  gitleaks_sarif_status=$?
fi
echo "::endgroup::"

gitleaks_status=0
if (( gitleaks_json_status != 0 || gitleaks_sarif_status != 0 )); then
  gitleaks_status=1
fi

cat > "$report_dir/static-security-status.json" <<EOF
{
  "forgePreflight": $forge_status,
  "slither": $slither_status,
  "semgrep": $semgrep_status,
  "aderyn": $aderyn_status,
  "halmos": $halmos_status,
  "gitleaks": $gitleaks_status,
  "gitleaksJson": $gitleaks_json_status,
  "gitleaksSarif": $gitleaks_sarif_status
}
EOF

if (( forge_status != 0 || slither_status != 0 || semgrep_status != 0 || aderyn_status != 0 || halmos_status != 0 || gitleaks_status != 0 )); then
  echo "Static security failed: forge=$forge_status slither=$slither_status semgrep=$semgrep_status aderyn=$aderyn_status halmos=$halmos_status gitleaks=$gitleaks_status"
  exit 1
fi

echo "All static security scanners passed."
