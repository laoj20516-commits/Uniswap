# sync-node-transparent

Transparent-proxy baseline for SyncNode, kept as a **standalone** package that is
fully independent of the UUPS + Permit2 package (`packages/Data-Sync-Utils-`).

> A deployed UUPS/ERC1967 proxy cannot be converted to a Transparent proxy. This
> package is a **separate, fresh deployment** with its own addresses; it does not
> reuse or migrate the existing Sepolia UUPS node.

The source of truth is `contracts/`. The annotated walkthrough in
[`SyncNode_EmptyLogic_DataNode_SyncEngineV2_Factory_统一完整合约.md`](./SyncNode_EmptyLogic_DataNode_SyncEngineV2_Factory_%E7%BB%9F%E4%B8%80%E5%AE%8C%E6%95%B4%E5%90%88%E7%BA%A6.md)
describes the earlier v3.1 snapshot (before the strict line and V3).

## Architecture

```
Safe 2/3
   -> TimelockController            (delay-gated; Safe is sole proposer + executor)
      -> ProxyAdmin (one per node)  (owned by the Timelock)
         -> TransparentUpgradeableProxy
```

Strict single upgrade line — each implementation **inherits** the previous one, so every
step only appends storage:

| Step | Implementation | How the proxy gets there | Adds |
|------|----------------|--------------------------|------|
| 0 | `EmptyLogic` | `SyncNodeFactory` creates the proxy with `initialize(owner)` | owner (ERC-7201), `onlyProxyAdmin` guard |
| 1 | `DataNode is EmptyLogic` | `upgradeAndCall(proxy, DataNode, "")` | nothing (pure transition step) |
| 2 | `SyncEngineV2 is DataNode` | `upgradeAndCall(proxy, V2, initializeV2(ops))` | `ops` (slot 0), pause, `sync`, `receive()` + `rescueETH`, `rescueERC20` |
| 3 | `SyncEngineV3 is SyncEngineV2` | `upgradeAndCall(proxy, V3, initializeV3())` | Permit2 AllowanceTransfer pull (no new storage) |

- **V2 path:** the customer does ERC-20 `approve(nodeProxy)` then calls `sync(token, amount)`;
  funds move from `msg.sender` to `ops`.
- **V3 path (Permit2 AllowanceTransfer):** the customer does `approve(Permit2)` once and signs one
  `PermitSingle` with `spender = nodeProxy`. Ops/owner call `syncWithAllowancePermit` (register +
  first pull), then `pullWithAllowance` within the signed amount/expiration. Funds always go to
  `ops`. `permit2` is an immutable constructor argument of the implementation (canonical
  `0x000000000022D473030F116dDEE9F6B43aC78BA3` on public networks); a permit whose spender is not
  this node is rejected. Both pull functions are `nonReentrant whenNotPaused onlyOps`.
- **ETH:** plain ETH transfers revert on `EmptyLogic` / `DataNode`; `receive()` arrives together
  with `rescueETH` in V2, so ETH can never be stranded on a step without a withdraw path.
- **ERC-20 sent straight to the node:** a plain `transfer` to the proxy cannot be refused on any
  step. From V2 on, `rescueERC20(token, amount)` (owner only, `nonReentrant`, works while paused,
  bounded by the node's balance) moves it to the current `ops` — the recipient is not a parameter,
  so node-held tokens follow the same `target = ops` invariant as `sync`. Tokens sent during
  `EmptyLogic` / `DataNode` become recoverable once the node reaches V2. It only touches the node's
  own balance, never a user's approval.
- **Single upgrade path only:** `Safe -> Timelock -> ProxyAdmin -> proxy`. No UUPS,
  no `_authorizeUpgrade`, no factory-driven upgrades.
- The existing UUPS nodes of `packages/Data-Sync-Utils-` keep running and are not migrated.

## Build config (frozen)

solc **0.8.26** / OpenZeppelin **5.6.1** / optimizer **200** / viaIR **false** / evm **Cancun**.
Every file under `contracts/` pins `pragma solidity 0.8.26;`.

## Fixes applied vs the original baseline

1. **Migration initializers are ProxyAdmin-only.** `initializeV2` / `initializeV3` run via
   `ProxyAdmin.upgradeAndCall`, i.e. the proxy delegatecalls them with
   `msg.sender == ProxyAdmin`, so `onlyOwner` would make the atomic upgrade+init impossible.
   A bare public `reinitializer(N)` is not enough either: if governance ever upgrades with
   empty data and initializes in a later tx, anyone can front-run `initializeV2(attacker)` and
   own `ops` forever. Both are guarded by `onlyProxyAdmin`
   (`msg.sender == ERC1967Utils.getAdmin()`, defined once in `EmptyLogic`); a non-atomic upgrade
   can still be completed with a second `upgradeAndCall`. Permanent regression:
   `test/migrationAuth.test.ts`.
2. **`ReentrancyGuardUpgradeable` does not exist in OZ 5.6.1.** Use the non-upgradeable
   `@openzeppelin/contracts/utils/ReentrancyGuard` (ERC-7201 namespaced storage, proxy-safe,
   no `__ReentrancyGuard_init`).

## Commands

```bash
npm install          # first time
npm run build        # hardhat compile
npm test             # 59 passing, 10 pending (the fork suite is skipped unless MAINNET_FORK=1)
npm run test:fork    # canonical Permit2 on a pinned mainnet fork (needs MAINNET_RPC_URL, see below)
npm run test:forge   # Foundry fuzz + invariant suite (test/foundry), 15 tests
npm run lint:sol     # solhint 6.2.4, --max-warnings 0 (contracts + mocks/tests)
npm run security:deps  # npm audit gate: moderate+ fails, low only via security/dependency-audit-allowlist.json

npm run storage:baseline   # (re)freeze security/storage-layout-baseline.json
npm run storage:check      # per-step check EmptyLogic -> DataNode -> V2 -> V3 + baseline drift
npm run manifest:freeze    # (re)freeze security/release-manifest.json (ABI + bytecode hashes)
npm run manifest:check     # fail if artifacts drifted

npm run deploy:local       # deploy full stack on the ephemeral hardhat chain

npm run security:static    # Aderyn + Gitleaks + Slither + Semgrep + Halmos
```

### Static security (Aderyn, Gitleaks, Slither, Semgrep, Halmos)

Binaries are **not** copied into this package. `scripts/security/run-static-security.cjs`
resolves them from the UUPS machine install:

| Tool | Where | Pin / version check |
|------|--------|---------------------|
| Aderyn 0.6.8 | `../Data-Sync-Utils-/tools/bin` (`AUDIT_TOOLS_BIN`) | exact, else 127 |
| Gitleaks 8.24.2 | same | exact, else 127 |
| Slither | `%AppData%\Python\Python310\Scripts` (`AUDIT_PYTHON_SCRIPTS`) | must exist (UUPS CI is 0.11.3; this machine is 0.11.6) |
| Semgrep | same | must exist (UUPS CI is 1.99.0; this machine is 1.177.0) |
| Halmos 0.3.3 | `../Data-Sync-Utils-/tools/bin` | exact, else 127 |
| forge (for Halmos) | `~/.foundry/bin` (`FOUNDRY_BIN`) | must exist |

There is no generic PATH fallback. Reports go to `security-reports/` (gitignored).
Run one scanner with `npm run security:aderyn` / `security:gitleaks` / `security:slither` /
`security:semgrep` / `security:halmos`.

- **Aderyn** — scope in `aderyn.toml`: `contracts/` minus `mocks` and `governance`
  (`GovernanceImports.sol` only re-imports OZ `TimelockController`). Only the by-design
  detectors `centralization-risk` and `push-zero-opcode` are excluded (reasons in the file).
  Every high or low finding fails the gate; a reviewed false positive is silenced at the line
  with `// aderyn-ignore-next-line(<detector>)` plus a reason. Current suppressions:
  `unchecked-return` on the two constructor `_grantRole` calls in `SyncNodeFactory` (always
  `true` on fresh state) and `empty-block` on `SyncEngineV3.initializeV3()` (only bumps the
  initialized version). A report with 0 analysed source units also fails.
- **Gitleaks** — default ruleset via `.gitleaks.toml`. `gitleaks dir` scans the working tree
  (uncommitted files included; generated trees are allowlisted because `dir` ignores
  `.gitignore`). `.env` / `.npmrc` are deliberately not allowlisted. Once the package has
  commits, the runner also scans this package's git history (`--log-opts=-- <package path>`).
- **Slither** — `slither.config.json`: skip dependencies / mocks / governance, `fail_on: low` (same bar
  as Aderyn: any Low-or-higher finding fails; mutation-checked by dropping the `ConfigUpdate` emit).
  The runner compiles with this package's Hardhat first and passes `--compile-force-framework
  hardhat --hardhat-ignore-compile`: `foundry.toml` serves only Halmos and `test:forge`, and letting
  crytic-compile build runs `hardhat clean --global`, which wipes the shared solc cache.
  Only `naming-convention` is detector-excluded (style). `initializeV2` emits `ConfigUpdate`
  so `events-access` is a real check, not a suppression. `rescueETH`'s ETH `call` is marked
  `// slither-disable-next-line low-level-calls` — there is no ERC-20-style return for ETH.
- **Semgrep** — local `.semgrep.yml` only (no `p/security-audit` download): `tx.origin`,
  `selfdestruct`/`suicide`, `delegatecall`, `eval`/`new Function`. Scans `contracts/`,
  `scripts/`, `test/` explicitly so untracked files in this package are included.

- **Halmos** — symbolic proofs in `test/halmos/`, built through a minimal `foundry.toml` that
  mirrors the Hardhat compiler settings (solc 0.8.26 / optimizer 200 / cancun). `forge-std` and
  `halmos-cheatcodes` resolve by remapping to the submodules already in
  `../Data-Sync-Utils-/lib` (nothing copied); Foundry output goes to `out/` + `cache_forge/` so it
  never touches Hardhat's `artifacts/` / `cache/`. Bounds are pinned in `halmos.toml`; a solver
  timeout fails. `scripts/security/check-halmos-report.cjs` also fails if any of the 9 required
  proofs did not run. `foundry.toml` sets `ast = true`: Halmos needs the AST in `out/`, and
  forge's incremental cache does not rebuild a file just because Halmos asks for `--ast`, so
  artifacts left by `test:forge` would otherwise be skipped (`KeyError: 'ast'` →
  `SyncEngineV3 is not found`). If an older checkout already has AST-less artifacts, run
  `forge build --force` once.
  - `OnlyProxyAdminHalmos` (real factory -> TUP -> ProxyAdmin, owner standing in for the
    Timelock): no caller but the ProxyAdmin, with any V3 calldata, changes the implementation
    slot, admin slot or initialized version; every state-changing ProxyAdmin call from a
    non-owner reverts; after a non-atomic upgrade nobody can run the pending `initializeV2` /
    `initializeV3` outside `upgradeAndCall` (symbolic form of the front-run regression), and a
    non-owner cannot set `ops`; plus a non-vacuity check that governance completes the migration.
  - `FundsFlowToOpsHalmos` (V3 node, user approved both the node and Permit2 with symbolic
    amounts/expiration, the node also holding symbolic stray tokens): after any call with any V3
    calldata, neither the user nor the node gains tokens; if the user's balance dropped the
    caller was the user, ops or the owner; if the node's balance dropped the caller was the
    owner; in both cases `ops` is unchanged and received exactly user drop + node drop; no third
    party ever changes balance; plus non-vacuity checks that `sync`, `pullWithAllowance` and
    `rescueERC20` really deliver to ops.
  - Mutation-checked: removing `onlyProxyAdmin` from `initializeV2`, or `onlyOps` from
    `pullWithAllowance`, makes the matching proof fail with a counterexample.

Findings fixed while wiring scanners: `nonReentrant` before the access modifier, pragmas
pinned to `0.8.26`, `receive()` moved to V2 next to `rescueETH`, and `ConfigUpdate` on
`initializeV2`.

### Foundry fuzz + invariant suite (`npm run test:forge`)

`scripts/run-forge-tests.cjs` runs `forge test --offline` with forge from `FOUNDRY_BIN` /
`~/.foundry/bin` (no PATH fallback) and `forge-std` from `../Data-Sync-Utils-/lib`. Extra args
pass through (`npm run test:forge -- --match-test Sync -vvv`). Hardhat stays the build of record;
`foundry.toml` mirrors its compiler settings. Fuzz/invariant failure seeds persist under
`cache_forge/` (forge's default `cache/` is Hardhat's). `test/shared/NodeFixture.sol` deploys the
real line (factory -> TUP -> per-node ProxyAdmin -> DataNode -> V2 -> V3) and is shared with the
Halmos proofs.

- `test/foundry/SyncEngineV3.fuzz.t.sol` (256 runs each): `sync` delivers exactly the amount to
  ops; `sync` never spends another user's approval; only ops/owner can pull; pulls are bounded by
  the Permit2 allowance; a real EIP-712 permit then pull delivers to ops and cannot be replayed;
  a permit from another key or naming another spender is rejected; non-owners cannot administer;
  the pending `initializeV2` is ProxyAdmin-only; `rescueETH` is owner-only and bounded;
  `rescueERC20` is bounded by the node balance and only ever pays ops.
- `test/foundry/FundsFlow.invariants.t.sol` (64 runs x depth 32, `fail_on_revert = true`): a
  handler mixes user syncs, ops/owner pulls, Permit2 re-grants, stray transfers to the node,
  owner `rescueERC20`, owner `ops` rotation and pause toggles with attacker attempts (pull /
  config / both initializers / rescueERC20 / ownership). Invariants: user funds and stray node
  tokens only ever reach a configured ops address; the node holds exactly stray − rescued; the
  ghost ledger matches on-chain balances; no attacker attempt ever succeeds; implementation,
  ProxyAdmin and initialized version never move.
- Mutation-checked: removing `onlyOps` from `pullWithAllowance`, or sending `sync` to the node
  instead of ops, fails both a fuzz test and two invariants.

### solhint (`npm run lint:sol`)

solhint 6.2.4 (exact devDependency, same version as `Data-Sync-Utils-`) with
`--max-warnings 0`, so any warning fails. Two configs, both on `solhint:recommended` with
`compiler-version` pinned to exactly `0.8.26`:

- `.solhint.json` — production `contracts/` (mocks excluded). Off: `use-natspec` (documentation
  completeness, not safety), `immutable-vars-naming` (SNAKE_CASE would rename the public
  `implementation()` / `proxyAdminOwner()` / `permit2()` getters scripts and the manifest rely
  on), `gas-indexed-events` (indexing a bool / amount has no filter value and changes log layout).
  Line suppressions: `no-empty-blocks` on `SyncEngineV3.initializeV3()` and `no-unused-import`
  in `GovernanceImports.sol` (both by design, reasons inline).
- `.solhint.tests.json` — `contracts/mocks/` and `test/**/*.sol`. Additionally off: forge naming
  (`test*_` / `check_` / `invariant_`), `import-path-check` (does not read foundry remappings;
  forge compiles every import), low-level calls (symbolic calldata), empty `catch` blocks in the
  handler, multiple contracts per file, mock assembly, and the `gas-*` hints.
- Negative-checked: a floating pragma in a contract or an unused import in a test fails the run.

**Not wired** (do not copy `lib/`):

| Tool | In Data-Sync-Utils- | Why |
|------|---------------------|-----|
| `security:secrets` / `audit:prod` | TS helpers | Gitleaks already covers secrets; the yarn-audit helper is Yarn-specific, this package uses `security:deps` (npm audit, same policy) |

### Dependency audit (`npm run security:deps`)

Toolchain: Node `>=20.18.1` (`engines`), Hardhat **2.29.1** (latest 2.x), ethers 6.17.0,
hardhat-chai-matchers 2.1.2 / hardhat-ethers 3.1.3 / hardhat-network-helpers 1.1.2. Transitive
fixes are pinned in `package.json` `overrides` (`adm-zip`, `cookie`, `mocha > diff` 8.0.3,
`serialize-javascript`, `tmp`, `undici` 6.29.0, `uuid`). `diff` is scoped to mocha because
ts-node's `diff@^4` already resolves to the patched 4.0.4. After changing an override, delete
`package-lock.json` and reinstall: `npm install --package-lock-only` keeps existing nested entries.

`scripts/security/check-dependency-audit.cjs` runs `npm audit --json` over every dependency
(dev included) and writes `security-reports/dependency-audit.json`:

- any advisory at **moderate or above** fails (an allowlist entry cannot waive it);
- a **low** fails unless its GHSA is in `security/dependency-audit-allowlist.json`
  (entries must declare `severity: "low"` and a reason; stale entries are reported);
- audit/network failure exits 2 (never a silent pass).

Current state: 0 moderate/high/critical. The only allowlisted advisory is elliptic
GHSA-848j-6mx2-7j84 — every published elliptic version is affected and it is reached only
through Hardhat 2 dev tooling; removing it requires the Hardhat 3 migration.

Note: under `hardhat test`, mocha failure output has no colored diff — hardhat-chai-matchers
overrides `deep.equal`; this predates the upgrade (`diff` 8 works under plain mocha).

### deploy + post-deploy topology check (persistent local chain)

`hardhat run` spins up a fresh in-memory chain per invocation, so deploy and verify must
share one chain. Use a persistent node:

```bash
npx hardhat node                               # terminal 1 (keep running)
npm run deploy:localhost                        # terminal 2 -> deployments/localhost.json
npm run verify-deployment:localhost             # asserts the governance invariants below
```

`scripts/verify-deployment.ts` reads `deployments/<network>.json` and asserts (read-only):
each node proxy's **ProxyAdmin is owned by the Timelock** (not the factory), the **Timelock
grants PROPOSER/EXECUTOR to the Safe** with the expected `minDelay`, the node is
**bootstrapped on EmptyLogic** and owned by the configured owner, the factory registry
agrees, the DataNode / V2 / V3 implementations report the expected versions, and V3 is bound
to the recorded Permit2 (with code). Verified locally: **14/14 invariants hold**.

`storage:check` enforces, for every step of the line: the next contract directly inherits the
previous one (read from the solc AST), the previous sequential layout is an exact prefix of the
next, `EmptyLogic`/`DataNode` occupy no sequential slots, `SyncEngineV2.ops` is slot 0, and
nothing drifted from `security/storage-layout-baseline.json`.

## Tests (local, all passing)

- `test/governance.test.ts` — Safe 2/3 -> Timelock -> ProxyAdmin.upgradeAndCall:
  2/3 threshold (1 confirm does not schedule), timelock delay enforced (no execute before
  delay; executes after `time.increase`), `initializeV2` runs and owner is preserved,
  post-upgrade `sync()` works, and permission assertions (non-owner / non-proposer /
  non-executor / non-Timelock all rejected).
- `test/upgrade.test.ts` — full line EmptyLogic -> DataNode -> V2 -> V3 (owner / ops /
  initialized version / implementation slot after each step), plain ETH rejected on
  EmptyLogic / DataNode, ETH accepted from V2 on and rescuable, re-init rejected, zero ops rejected, only ProxyAdmin owner can upgrade,
  implementations locked, `sync()` on V2.
- `test/migrationAuth.test.ts` — **permanent front-run regression**: after a non-atomic upgrade,
  attacker / node owner / ProxyAdmin owner calling `initializeV2` or `initializeV3` directly are
  rejected with `OnlyProxyAdmin`, `sync()` stays unusable, and governance recovers with a second
  `upgradeAndCall`. (Removing the guard makes three of these fail.)
- `test/syncEngineV3.test.ts` — Permit2 pull with real EIP-712 `PermitSingle` signatures against
  `MockPermit2` (canonical domain/typehashes/errors): register + pull, repeat pulls until a finite
  allowance is exhausted, unlimited not decremented, expiration, customer revoke, wrong signer,
  nonce replay, foreign spender, onlyOps (ops/owner allowed), funds always to current ops,
  zero-input rejects, pause, reentrancy blocked by the guard, interface selectors pinned to
  canonical Permit2.
- `test/storageLayoutRules.test.ts` — the prefix / inheritance rules used by `storage:check`.
- `test/governanceBatch.test.ts` — the shared proposal encoder (`scripts/lib/upgradeProposal.ts`)
  driven through a real Safe 2/3 -> Timelock -> per-node ProxyAdmin: `operationId` matches
  `hashOperation` / `hashOperationBatch`, a fleet upgrades in one Safe round with per-node `ops`,
  and the batch is all-or-nothing when one ProxyAdmin is not owned by the Timelock.
- `test/fork/permit2.fork.test.ts` — **V3 against the canonical Permit2 bytecode** on a mainnet
  fork pinned at block 22,000,000: domain separator equals the no-version EIP-712 domain the mock
  uses, register + pull to ops, repeat pulls until a finite allowance is exhausted, unlimited not
  decremented, expiration, customer revoke, wrong signer / replay / expired `sigDeadline`, foreign
  spender, and a USDT pull (no-bool-return token). Every Permit2 revert is decoded through the
  `MockPermit2` ABI, so a passing run also proves the mock's errors match canonical Permit2.

### Mainnet fork suite (read-only)

```powershell
$env:MAINNET_RPC_URL = '...'   # archive-capable mainnet RPC; this session only, never commit
npm run test:fork              # preflight (chain 1, pinned block, Permit2 code, USDT holder) + 10 tests
```

`scripts/run-fork-tests.cjs` runs `scripts/check-mainnet-fork.ts` first, which fails fast with the
real reason (wrong chain, RPC cannot serve the pinned block, missing state), then sets
`MAINNET_FORK=1` for the Hardhat child only. Pins live in `scripts/lib/mainnetFork.ts`. Nothing is
ever sent to mainnet.

## Sepolia (real deployment — GUARDED)

Chain writes are never performed automatically. Provide secrets in the shell for a single
session (do not put them in `.env` or commit them):

```powershell
$env:SEPOLIA_RPC_URL = '...'
$env:DEPLOYER_PRIVATE_KEY = '...'   # Sepolia testnet key only
$env:SAFE_ADDRESS = '0x...'         # existing Gnosis Safe (2/3)
$env:PUBLIC_NETWORK_CONFIRM = 'sepolia'
npm run deploy:sepolia
```

`deploy.ts` refuses any public network unless `PUBLIC_NETWORK_CONFIRM` matches the selected
network. On public networks V3 binds canonical Permit2 (override with `PERMIT2_ADDRESS`;
the script refuses an address without code).

To move a node one step along the line, encode the Safe payloads (read-only, no tx). The script
refuses unless each node is on the direct predecessor and `NEW_IMPL` is the expected next contract:

```powershell
$env:NODE_PROXY='0x...'
$env:STEP='datanode'; $env:NEW_IMPL='0x<DataNode impl>'                       # step 1
$env:STEP='v2';       $env:NEW_IMPL='0x<SyncEngineV2 impl>'; $env:OPS='0x...'  # step 2
$env:STEP='v3';       $env:NEW_IMPL='0x<SyncEngineV3 impl>'                    # step 3
npm run propose-upgrade:sepolia      # prints schedule() + execute() calldata for the Safe
```

`NODE_PROXY` (and, for step `v2`, `OPS`) accept a comma/space/newline separated list. One proxy
emits `schedule` / `execute`; several emit a single `scheduleBatch` / `executeBatch`, so the Safe
signs **one round** for the whole fleet (each node keeps its own ProxyAdmin as the batch target).
For step `v2`, `OPS` is either one address applied to all nodes or exactly one per node. The whole
batch is atomic: if any node's ProxyAdmin is not owned by the Timelock, `executeBatch` reverts and
nothing is upgraded. The script also rejects duplicate proxies and `PROXY_ADMIN` in batch mode.

```powershell
$env:STEP='datanode'; $env:NODE_PROXY='0xNodeA,0xNodeB,0xNodeC'; $env:NEW_IMPL='0x<DataNode impl>'
npm run propose-upgrade:sepolia      # one scheduleBatch() + executeBatch() for all three
```

The `schedule`/`execute` encoding and `operationId` are produced by `scripts/lib/upgradeProposal.ts`,
which `test/governanceBatch.test.ts` drives through a real Safe -> Timelock -> ProxyAdmin to confirm
the `operationId` matches `TimelockController.hashOperation(Batch)` and the fleet upgrades in one round.

After a real Sepolia deploy, run the same topology check against the live chain before any
hand-off (read-only, no tx):

```powershell
npm run verify-deployment:sepolia    # 14 governance invariants on the deployed stack
```

## Release Gate status

| # | Item | Status |
|---|------|--------|
| 1 | solc/OZ pinned + real compile | Done (0.8.26 / 5.6.1) |
| 2 | Per-step storage-layout validation EmptyLogic -> DataNode -> V2 -> V3 | Done (`storage:check`) |
| 3 | Strict single line enforced by inheritance (checked from the AST) | Done (`storage:check`) |
| 4 | Native OZ 5.6.1 `ProxyAdmin.upgradeAndCall()` integration test, full line | Done (`upgrade.test.ts`) |
| 5 | Migration initializer caller semantics (ProxyAdmin-only, front-run regression) | Done (`migrationAuth.test.ts`) |
| 6 | initializer / reinitializer / impl-lock tests | Done |
| 7 | Safe -> Timelock -> ProxyAdmin permission + delay governance test | Done (`governance.test.ts`) |
| 8 | Deploy topology verification (governance + impl versions + Permit2 binding) | Done locally (`verify-deployment.ts`, 14/14 on persistent localhost) |
| 9 | Sepolia full-flow | Pending (needs secrets + on-chain write; `deploy.ts` + `verify-deployment:sepolia` ready) |
| 10 | Freeze ABI / storage layout / bytecode hash / deploy manifest | Done for ABI+bytecode+storage (incl. V3); deploy manifest pending real Sepolia deployment |
| 11 | V3 against canonical Permit2 bytecode (mainnet fork) | Done (`npm run test:fork`, 10/10 on block 22,000,000) |
| 12 | Static security: Aderyn, Gitleaks, Slither (`fail_on: low`), Semgrep | Done (`npm run security:static`) |
| 13 | Halmos proofs: ProxyAdmin-only upgrade/migration, user and node-held funds only to ops | Done (`npm run security:halmos`, 9/9) |
| 14 | Foundry fuzz + invariant suite (funds only to ops, attacker never succeeds) | Done (`npm run test:forge`, 15/15) |
| 15 | solhint, zero warnings | Done (`npm run lint:sol`) |
| 16 | Dependency audit: no moderate+, lows only via reviewed allowlist | Done (`npm run security:deps`) |
