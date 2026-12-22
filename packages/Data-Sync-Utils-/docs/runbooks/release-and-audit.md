# Release and audit-evidence runbook

1. Work from the exact release candidate and record its commit, or document why Git provenance is
   unavailable.
2. Run compilation, focused tests, lint, typecheck, secret scanning, dependency checks, and storage
   layout checks applicable to the release.
3. Verify each public-chain manifest is versioned and named by chain ID. Reject legacy
   network-name deployment files for operations.
4. Run the read-only readiness check against each target chain. Resolve all failures and review all
   warnings.
5. Generate the audit evidence package and independently recompute `SHA256SUMS`.
6. Provide the package, compiler settings, test results, known limitations, and scope to the
   independent auditor.

The package status must remain `pending-third-party-audit` until a named third party completes a
review and supplies a verifiable report. Do not describe internal assessment, passing tests, source
verification, or code-hash matching as a completed security audit.

Release approval must explicitly record unresolved findings and acknowledge that blockchain
transactions cannot be automatically rolled back. Recovery uses reviewed follow-up transactions
under the applicable owner or timelock authority.

## Executable commands

Align with the README quality list, then package evidence:

```powershell
yarn install --frozen-lockfile
yarn audit:prod                 # production dependency advisories (not Yarn native audit)
yarn audit:all                  # prod + dev: moderate+ fails, lows only via security/dependency-audit-allowlist.json
yarn security:secrets
yarn security:tools             # first run: pinned Aderyn + Halmos into tools/bin
yarn security:static            # Slither, Semgrep, Aderyn, Halmos (bounded proofs), Gitleaks
yarn lint --max-warnings=0
yarn typecheck
yarn solhint
yarn build
yarn dist:validate
yarn test:all                   # requires archive MAINNET_RPC_URL for fork steps
yarn verify:lifecycle
yarn storage:check
yarn coverage:check

# Read-only ops gate (needs RPC_URL + chain manifest)
yarn ops:readiness

# Evidence package → results/audit/ (recompute SHA256SUMS independently)
yarn audit:package

# Optional: validate an existing DeploymentManifestV3
yarn evidence:validate -- --chainId 11155111 --rpc $env:SEPOLIA_RPC_URL
```

Artifact expectations:

| Command | Typical output |
| --- | --- |
| `yarn test:all` | `results/contract-tests-report.json` |
| `yarn security:static` | `security-reports/` (per-scanner JSON/SARIF, `halmos.json`, `static-security-status.json`) |
| `yarn audit:package` | `results/audit/` + checksums |
| `yarn evidence:validate` | pass/fail on chain-isolated manifest |
| `yarn ops:readiness` | JSON readiness report under `results/operations/` (or configured path) |

Related: `docs/runbooks/monitoring.md`, `security/internal-security-assessment.md`, README CI section
(`quality.yml` is a subset — do not treat green PR CI alone as a full release gate).
