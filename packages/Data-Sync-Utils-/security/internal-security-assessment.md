# Internal Security Assessment

> Classification: Internal security assessment  
> Baseline date: 2026-09-08  
> Last numbers refresh: 2026-09-13 (tests / coverage gates aligned with README)  
> Deployment status: No chain deployment occurred

## 1. Assurance statement

This report is an internal engineering assessment of the current repository baseline. It is **not** an independent security audit, formal verification, certification, attestation, or guarantee that the system is free of vulnerabilities.

The deterministic Mainnet fork suite is implemented. Ordinary `yarn test` leaves
fork cases pending; `yarn test:all` requires archive `MAINNET_RPC_URL` or fails
closed on those steps. Local governance tests passed, but no actual Safe or
Timelock was deployed on a public chain. Slither, Semgrep, and Gitleaks run in
Linux GitHub Actions (`quality.yml`); local Windows hosts are not a substitute.
A GitHub remote and CI workflows are connected.

Consequently, this assessment does not claim that all static-analysis findings are clean.

## 2. Scope

Reviewed baseline:

- `contracts/`: Factory, node implementations, ERC20 helpers, Permit2 integration, mocks and test helpers.
- `scripts/`, `src/`, `utils/`, `types/`: deployment, upgrade, governance, manifest, security and operational tooling.
- `test/`: Hardhat and Foundry unit, fuzz, invariant, upgrade and attack tests.
- `hardhat.config.ts`, `foundry.toml`, `tsconfig.json`, `package.json`, lockfile and lint/coverage configuration.
- `security/storage-layout-baseline.json`.
- `.github/workflows/quality.yml`, `nightly-security.yml`, and `governance-plan.yml`.
- README and architecture documentation consistency.

Out of scope or not executed:

- Any live Mainnet or Sepolia deployment, transaction, source verification or role handoff.
- Actual Safe deployment and operational signer review.
- Treating green `quality.yml` alone as a full release gate (`test:all` /
  `verify:lifecycle` / `local:drill` remain local/operator responsibilities).
- Third-party independent audit or formal verification.
- Substituting local Windows static scanners for Linux Actions results.
- Production monitoring, incident response and live key-management validation.

## 3. Production baseline

### Governance and upgrades

Target topology:

```text
Safe -> TimelockController -> SyncNodeFactory -> ERC1967Proxy node
```

- Safe is the intended Timelock proposer/canceller.
- TimelockController is intended to hold Factory `DEFAULT_ADMIN_ROLE`, `ADMIN_ROLE`, and `UPGRADER_ROLE`.
- Factory is the only node upgrade path; node `_authorizeUpgrade` requires the Factory.
- Node owner retains operational control: configure/transfer `ops`, pause/unpause, rescue ETH/ERC20, and configure batch size.
- Operational ownership does not permit direct node upgrades.

The local governance Timelock test passed. No actual Safe/Timelock deployment or production role renunciation has occurred.

### Networks and Permit2

Supported public networks are strictly:

- Mainnet, chain ID `1`
- Sepolia, chain ID `11155111`

Public-network configuration fails closed when RPC/private-key requirements are absent, chain ID is wrong, Permit2 is overridden, or canonical Permit2 has no code. Public chains only accept canonical Permit2:

`0x000000000022D473030F116dDEE9F6B43aC78BA3`

Local chain ID `31337` remains development-only.

### Deployment manifests

`DeploymentManifestV3` with V2 read compatibility:

- is isolated by chain ID;
- accepts only chain IDs `1`, `11155111`, and `31337`;
- records and validates receipts, observed blocks, constructor arguments, runtime code hashes and role observations;
- enforces canonical Permit2 on public chains;
- requires non-zero Safe, Timelock, and minimum delay on public chains;
- validates again before saving;
- saves through exclusive temporary-file creation and atomic rename;
- defaults legacy migration to dry-run and writes only when explicitly requested.

### Storage layout

Required shared upgradeable layout:

- slot `0`: `ops`
- slot `1`: `maxBatchSize`
- slot `2`: `factory`
- slot `3`: `__gap` (`uint256[48]`)

## 4. Toolchain versions

- Node.js `22.13.1`
- Yarn `1.22.19`
- TypeScript `5.0.4`
- TypeScript `strict: true`, `noImplicitAny: true`
- OpenZeppelin Contracts `5.6.1`
- OpenZeppelin Contracts Upgradeable `5.6.1`
- Solidity/solc `0.8.26`, EVM `cancun` (pinned in both Hardhat and Foundry)
- Hardhat `2.29.1`
- solidity-coverage `0.8.17` (its `globby` is replaced by the local `tools/shims/globby-tinyglobby` shim)
- solhint `6.2.4`
- viem `2.55.8` and @nomicfoundation/hardhat-viem `2.1.4`, pinned for TypeScript `5.0.4`
  compatibility: viem `>=2.55.10` marks `_types/` as ESM (`"type":"module"`), which raises
  TS1479 under `module: Node16`; hardhat-viem `>=2.1.5` ships `.d.ts` files with import
  attributes, which need TS `>=5.3`. Lift both pins together with a TypeScript upgrade.
- Foundry Forge `1.3.6`

## 5. Verification results

> Numbers below track the 2026-09 documentation baseline. Authoritative coverage
> gates live in `scripts/check-coverage.ts`. Prefer `yarn test:all` +
> `yarn coverage:check` over stale snapshots in older assessment revisions.

### Tests

- Hardhat: `350 passing`, `34 pending` (fork / public-network cases stay pending during
  ordinary `yarn test`; measured 2026-10 on Node 22.13.1).
- Foundry: `118 passing`, `1 skipped` (MainnetFork path covered by
  `yarn forge:test:mainnet-fork` / `yarn test:all`).
- Local governance Timelock test / `yarn governance:local-drill`: available.
- Mainnet fork at block `22000000`: `yarn test` leaves cases pending;
  `yarn test:all` / `yarn test:mainnet-fork` **FAIL** without archive
  `MAINNET_RPC_URL`, and run fully when the RPC is ready.

### Coverage

Enforced thresholds (`scripts/check-coverage.ts`):

- Statements / lines / functions / branches: `>= 100%`

Recent local production-contract runs report **100%** on all four metrics.

### Dependencies and secrets

- Production dependency audit (`yarn audit:prod`): `0 advisories`.
- Full dependency audit incl. dev tooling (`yarn audit:all`): `0` moderate/high/critical; the only
  remaining lows are elliptic GHSA-848j-6mx2-7j84 (no patched release, Hardhat 2 tooling only),
  allowlisted in `security/dependency-audit-allowlist.json`. Removing them requires Hardhat 3.
- Unused `permit2-sdk` and `hardhat-gas-reporter` removed.
- OpenZeppelin updated to `5.6.1`. 5.5 removed `ReentrancyGuardUpgradeable` and made
  `UUPSUpgradeable` stateless: node logic contracts now inherit `ReentrancyGuard`, whose flag
  stays in the same ERC-7201 slot, so deployed node storage is unchanged. The non-upgradeable
  `SyncNodeFactory` loses `_status` at slot 1 and its later variables shift down one slot
  (new factory deployments only; locked by `security/storage-layout-baseline.json`).
- Forge lint: `0 findings`.
- Secret scan: clean on current text corpus (see latest local/`quality.yml` run;
  do not rely on older “171 files” snapshots).

## 6. Findings fixed in this baseline

1. ERC20 helper selector/return-data handling was corrected and regression-tested.
2. Proxy `maxBatchSize` initialization was made explicit.
3. Public-chain Permit2 was restricted to the canonical address with an on-chain code check.
4. Node upgrades were constrained to Factory-only authorization.
5. Factory owner/node indexing and compatibility mapping consistency were hardened.
6. Deployment state moved to chain-isolated `DeploymentManifestV3` evidence with V2 read compatibility.
7. Manifest writes became atomic; legacy migration became dry-run by default.
8. Storage layout was fixed and checked against a committed baseline.
9. TypeScript strictness now includes `noImplicitAny`; workspace TypeScript is pinned to `5.0.4`.
10. Node, OpenZeppelin and solc production versions were pinned.
11. Hardhat and Foundry behavioral/security suites and coverage thresholds were restored.
12. The unused `permit2-sdk` dependency was removed and the production audit reduced to zero advisories.
13. CI was separated into PR quality, nightly security and non-transactional governance-plan workflows.

## 7. Evidence commands

Run from the repository root with Node `22.13.1` and Yarn `1.22.19`:

```powershell
yarn install --frozen-lockfile
yarn audit:prod
yarn audit:all
yarn security:secrets
yarn lint --max-warnings=0
yarn typecheck
yarn solhint
yarn build
yarn test
yarn test:all
yarn verify:lifecycle
yarn coverage
yarn coverage:check
yarn storage:check
yarn forge:build
yarn forge:test
```

Optional checks requiring additional tools/credentials:

```powershell
# Requires MAINNET_RPC_URL (also covered by yarn test:all / test:mainnet-fork)
yarn test:mainnet-fork
yarn forge:test:mainnet-fork

# Same scanners as quality.yml static-security (Slither, Semgrep, Aderyn, Halmos, Gitleaks)
yarn security:tools && yarn security:static

# Equivalent analyzers are configured in quality.yml
slither . --filter-paths "node_modules|contracts/mocks" --fail-high --fail-medium
semgrep --config p/security-audit --config p/secrets .
gitleaks detect
```

Governance evidence should include:

```powershell
yarn test
yarn ts-node scripts/governance/validate.ts --config <reviewed-config> --out governance-artifacts/validation.json
yarn ts-node scripts/governance/payload.ts --config <reviewed-config> --operation <reviewed-operation> --out governance-artifacts/timelock.json
yarn ts-node scripts/governance/safe-builder.ts --config <reviewed-config> --operation <reviewed-operation> --out governance-artifacts/safe-transaction.json
```

The governance commands build and validate plans; they do not deploy, schedule, execute, verify, or otherwise submit transactions.

## 8. Residual risks and acceptance

### R1 — Static analyzers not yet executed

Slither, Semgrep and Gitleaks have no result for this workspace. Local unit/invariant results cannot substitute for these tools.

Acceptance: release owner must require successful CI static-security jobs and review retained artifacts/logs before deployment.

### R2 — Mainnet fork not yet executed

Canonical Permit2 behavior has a fixed-block fork suite but has not been exercised without an archive RPC; the real-USDT fixture must be verified at the pinned block before acceptance.

Acceptance: run credentialed fork tests before Mainnet release, including canonical Permit2 bytecode, signature/nonce/deadline, standard and representative non-standard tokens.

### R3 — Governance exists only as code and local tests

No Safe or Timelock has been deployed; signer threshold, signer independence, minimum delay, executor policy and deployer role renunciation are therefore unverified on-chain.

Acceptance: independently review Safe owners/threshold, deploy Timelock, validate topology on the target chain, transfer roles, renounce bootstrap roles and archive on-chain evidence.

### R4 — No independent assurance

The same engineering process that produced the code produced this assessment.

Acceptance: obtain an independent audit before protecting material value; consider formal verification for upgrade authorization, manifest-to-chain invariants and asset-flow properties.

Partial mitigation: Halmos proofs in `test/halmos/` (run by `yarn security:static` and CI) cover upgrade authorization (only the factory changes a node's implementation; the factory upgrades only for `UPGRADER_ROLE`) and asset flow (tokens taken from an approving user reach only `ops`). They are bounded symbolic execution within `halmos.toml` limits, not unbounded verification, and manifest-to-chain invariants remain uncovered.

### R5 — No live operational evidence

Monitoring, alerting, key custody, incident response, emergency pause and recovery have not been exercised in a production environment.

Acceptance: conduct a release rehearsal and incident-response tabletop; verify monitoring and emergency procedures on Sepolia before Mainnet.

### R6 — No deployment history

There is no chain deployment to compare against this baseline. Historical local artifacts are not proof of live state.

Acceptance: treat the first deployment as a controlled launch with independently verified bytecode, addresses, role assignments, manifest, transaction receipts and block confirmations.

## 9. Release checklist

### Code and reproducibility

- [ ] Work from the initialized git repository with reviewed commit SHA, remote review and clean tree.
- [ ] Install with Node `22.13.1`, Yarn `1.22.19`, and frozen lockfile.
- [ ] Confirm TypeScript `5.0.4`, OpenZeppelin `5.6.1`, and solc `0.8.26` (EVM `cancun`).
- [ ] Pass lint, strict typecheck, Solhint and compile.
- [ ] Pass all `133` local Hardhat tests (`yarn test`); separately run the `7` fork tests via `yarn test:mainnet-fork` / `yarn test:all` with archive RPC.
- [ ] Pass Foundry `26` local tests (`yarn forge:test`); cover MainnetFork via `yarn forge:test:mainnet-fork` / `yarn test:all`.
- [ ] Meet coverage gates in `scripts/check-coverage.ts` (all metrics `>= 100%`) and archive the report.
- [ ] Pass storage-layout baseline check.
- [ ] Confirm production dependency audit remains at `0 advisories`.
- [ ] Confirm secret scanner result and review any exclusions.

### CI and independent review

- [ ] Run PR quality workflow successfully.
- [ ] Run nightly security workflow successfully.
- [ ] Review Slither, Semgrep, Aderyn, Halmos and Gitleaks output; do not infer clean results from configuration alone.
- [ ] Complete a diff-based security review from a git repository.
- [ ] Resolve or explicitly accept every finding with owner and rationale.
- [ ] Obtain independent audit approval appropriate to value at risk.

### Network and Permit2

- [ ] Select only Mainnet `1` or Sepolia `11155111` for public deployment.
- [ ] Verify RPC-reported chain ID.
- [ ] Verify canonical Permit2 address and deployed code.
- [ ] Run Mainnet fork tests with valid RPC credentials before Mainnet.
- [ ] Prohibit Mock/custom Permit2 and unsafe override paths on public chains.

### Governance

- [ ] Review and deploy the actual Safe; verify owners and threshold.
- [ ] Review and deploy TimelockController; verify minimum delay and executor policy.
- [ ] Validate `Safe -> TimelockController -> SyncNodeFactory` on-chain.
- [ ] Transfer Factory admin/upgrader roles to Timelock.
- [ ] Renounce deployer/bootstrap roles.
- [ ] Confirm node upgrades can occur only through Factory.
- [ ] Confirm owner operational pause/rescue/config permissions remain intentional.
- [ ] Generate and independently review governance payloads before submission.

### Deployment records and launch

- [ ] Run migration in dry-run and review output before any write.
- [ ] Validate chain-isolated DeploymentManifestV3 evidence before and after deployment.
- [ ] Archive implementation bytecode/hash, proxy addresses, receipts, block numbers and confirmations.
- [ ] Verify deployed source and runtime bytecode.
- [ ] Perform Sepolia rehearsal, pause/rescue drill and rollback rehearsal.
- [ ] Enable monitoring and incident contacts before admitting value.
- [ ] Record explicit release-risk acceptance by accountable owners.

## 10. Assessment conclusion

The repository is a locally validated production release candidate with strong behavioral coverage and explicit fail-closed deployment controls. It is not yet an on-chain production deployment and must not be represented as independently audited, formally verified, certified, or fully static-analysis-clean. Release acceptance depends on successful CI security jobs, Mainnet-fork validation, actual Safe/Timelock deployment and role verification, independent review, and completion of the checklist above.
