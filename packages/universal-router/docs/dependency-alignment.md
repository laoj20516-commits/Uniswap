# Dependency alignment (Uniswap official)

| Package | OpenZeppelin | IERC721 metadata import (source) | Consumer |
|---------|--------------|-----------------------------------|----------|
| `@laotl5342/v3-periphery` | `3.4.2-solc-0.7` (official) | `token/ERC721/IERC721Metadata.sol` | Standalone Hardhat (`yarn test` in v3-periphery) |
| `@laotl5342/universal-router` | `5.0.2` (official UR main) | N/A in UR contracts | Hardhat + Forge |

Workspace **`packages/v3-periphery`** stays on upstream OZ3 paths. **`yarn sync:libs`** copies it into `lib/v3-periphery` and patches only `INonfungiblePositionManager.sol` to OZ5 `extensions/` paths so the router build uses a single OZ 5.0.2 graph. Hardhat uses the same patched tree (no duplicate remapping rules).

## Typechain (Hardhat tests)

Aligned with [Uniswap universal-router](https://github.com/Uniswap/universal-router): **`hardhat-typechain`** / ethers-v5 output under **`typechain/`** (not `@typechain/hardhat`’s default `typechain-types/`).

- Generate only via **`node scripts/run-typechain.cjs`** after `hardhat compile` (`compile:hardhat`). The script prunes `node_modules` barrels and deletes stale **`typechain-types/`** if present.
- Tests import **`@universal-router/typechain`** → `test/typechain.ts` (slim re-exports); deep paths use `typechain/…` directly.
- Do **not** enable `@typechain/hardhat` (regenerates duplicate trees and breaks Mocha on Node 22).
- Run tests with **`node scripts/run-hardhat-tests.cjs --no-compile`** after `yarn compile` (uses `test/hardhat-test-setup.cjs` + `ts-node/register`, same as official UR Mocha `require` hook).
- Hardhat tests: **`node scripts/run-hardhat-tests.cjs`** (`--import tsx`, no package `"type":"module"`). Before tests, **`scripts/ensure-permit2-sdk-dist.cjs`** builds **`@laotl5342/permit2-sdk`** when `dist/` is missing (integration Permit2 helpers import the SDK). Turbo `test:hardhat` also depends on `@laotl5342/permit2-sdk#build`. Env: **`scripts/resolve-hardhat-env.cjs`** + root **`scripts/load-env-defaults.cjs`** (same key order as `apps/web/hardhat.config.js`: `INFURA_API_KEY`, `REACT_APP_INFURA_KEY`, `FORK_URL`, `ETH_RPC_URL`, …). `hardhat.config.cjs` uses `/* eslint-env node */` like apps/web.
- Integration tests follow [Uniswap universal-router](https://github.com/Uniswap/universal-router): no `.ts` extensions, `import { ethers } from 'hardhat'`, `SignerWithAddress` from `@nomiclabs/hardhat-ethers/signers`, `revertedWithCustomError` via `@nomicfoundation/hardhat-chai-matchers`. Artifact ABIs: **`test/integration-tests/shared/abis.ts`** loads JSON from real Hardhat output (`artifacts/lib/…`, `artifacts/@laotl5342/…` — aligned with `remappings.txt` / `write-remappings.cjs`).

## Two sync tracks (read this first)

See **[sync-tracks.md](./sync-tracks.md)**. Summary:

- **`yarn sync:mainnet`** → pin `contracts/` + `lib/` to deploy `e1848a7a`; sets track `mainnet`.
- **`yarn sync:upstream`** → `sync:official-contracts` + workspace `sync:libs`; sets track `upstream`.
- **`yarn compile`** → mainnet track only; **does not** run `sync:libs`.
- **`yarn sync:libs`** → **blocked** while track is `mainnet` (prevents accidental bytecode drift).

## Scripts

| Script | Purpose |
|--------|---------|
| `yarn sync:mainnet` | Full mainnet pin + `.ur-sync-track.json` |
| `yarn sync:upstream` | UR main contracts + workspace `lib/` |
| `yarn sync:libs` | Workspace `lib/` only (blocked on mainnet track) |
| `yarn sync:libs:force` | Overwrite `lib/`; switches to upstream track |
| `yarn compile` | Mainnet: **pinned `lib/`** (`sync-mainnet-libs` if unpinned) + **`write-remappings.cjs`** + Hardhat + Forge (**no** workspace v4 overlay by default) |
| `yarn compile:upstream` | `sync:upstream` + compile |
| `yarn test:hardhat` | `compile` + Hardhat tests |
| `yarn test:hardhat:gate` | `compile` + smoke + `CheckOwnership` only (CI fast gate) |
| `yarn g:test:universal-router:gate` | Turbo wrapper for gate (root) |
| `yarn test:all` | Hardhat (+ snapshots) + Forge |
| `yarn verify:mainnet-bytecode` | Requires mainnet track; masks immutables vs `0x66a98…` |
| `yarn scan:ur-encoding` | Monorepo scan for legacy 5-param UR swap encodings |

## Root causes (Hardhat / gas failures)

### 1. Planner ABI must match **compiled** contracts

| Layer | Field | Where defined |
|-------|--------|----------------|
| UR V2/V3 swaps (mainnet `0x66a98…`) | **5 fields** (no `minHopPriceX36`) | `contracts/` pinned to `e1848a7a` via `yarn sync:mainnet-contracts` |
| UR main (future) | `minHopPriceX36` (6th param) | `Uniswap/universal-router` after v2.1.1 (#470); use `yarn sync:official-contracts` only when upgrading deploy |
| V4 swaps (mainnet pin) | **No** `maxHopSlippage` / `minHopPriceX36` on multihop | `lib/v4-periphery` @ `444c526` via `yarn sync:mainnet-libs` |

**Mainnet bytecode / fork tests:** `test/integration-tests/shared/v4Planner.ts` matches **pinned** `lib/v4-periphery` (same as [UR `e1848a7a` v4Planner](https://github.com/Uniswap/universal-router/blob/e1848a7a33b0b80f92460dacdf9491434351fefe/test/integration-tests/shared/v4Planner.ts)). Do **not** enable `UR_OVERLAY_WORKSPACE_V4_PERIPHERY=1` when verifying deploy bytecode.

**Workspace-only:** `packages/v4-periphery` may add `maxHopSlippage`, WRAP in `V4Router`, etc. Use overlay only for forward dev: `UR_OVERLAY_WORKSPACE_V4_PERIPHERY=1 yarn compile`.

### 2. `typechain/` vs `typechain-types/`

Only **`typechain/`** is generated (`scripts/run-typechain.cjs`). **`typechain-types/`** is a stale `@typechain/hardhat` artifact — deleted on each compile, gitignored.

### 3. `test/artifacts-stub/ERC20`

Gas tests use **`test/artifacts-stub/ERC20.ts`** from `scripts/sync-erc20-abi.cjs` after compile. Empty **`ERC20.json`** stubs were misleading and are removed; do not add them back.

### 4. `snapshot-gas-cost`

Only **universal-router gas tests** import `@laotl5342/snapshot-gas-cost`. **`permit2`**, **`v3-periphery`**, **`v4-periphery`** are vendored via `yarn sync:libs` into `lib/`; they do not need to depend on `snapshot-gas-cost`.

### 5. `swapRouter02Helpers` liquidity

Official UR uses `const liquidity = 1_000_000` for synthetic v3-sdk `Pool` objects in gas tests. Keep **`liquidity = 1_000_000`** in `swapRouter02Helpers.ts` (official). **`@laotl5342/v3-sdk`** throws **`InsufficientReservesError`** when exact-out cannot fully fill (fail-closed; upstream `@laotl5342/v3-sdk@3.25.2` still returns partial quotes). Default SwapRouter02 **gas** tests use **`V3Trade.createUncheckedTrade`** for exact-out calldata; integration tests use mainnet fork + real swaps.

### Optional: V3 gas with fork pool + `fromRoute`

| Script | Purpose |
|--------|---------|
| `yarn test:hardhat:v3-fork-gas` | `makeV3PoolFromFork` reads `slot0`/`liquidity` at fork block `20010000`, then `Trade.fromRoute` + gas snapshot |
| `UPDATE_SNAPSHOT=1 yarn test:hardhat:v3-fork-gas` | Refresh snapshots when fork liquidity changes |

Skipped in default `yarn test:hardhat` unless `RUN_V3_FORK_GAS=1` (set by `scripts/run-v3-fork-gas-tests.cjs`).

### 6. Monorepo packages vs `lib/`

| Workspace package | Role |
|-------------------|------|
| `packages/permit2` | Synced to `lib/permit2` |
| `packages/v3-periphery` | Synced to `lib/v3-periphery` (+ OZ5 import patch in sync script) |
| `packages/v4-periphery` | Workspace fork; **not** copied to `lib/` on mainnet compile unless `UR_OVERLAY_WORKSPACE_V4_PERIPHERY=1` |
| `packages/snapshot-gas-cost` | Gas snapshot helper for UR tests only |

Fix bugs in the **owning package** (or sync script), then `yarn sync:libs` + recompile.

### 7. `remappings.txt` → `lib/` (Forge + Hardhat)

`scripts/write-remappings.cjs` runs on every `yarn compile`. **Do not** point `solmate/`, `permit2/`, `@laotl5342/v3-periphery/`, or `@uniswap/v4-*` at hoisted `node_modules/` — those live under **`lib/`** after `sync:mainnet-libs`.

**v2/v3-core (mainnet):** use official npm pins via **`lib/v2-core`** (`4dd59067`, `@uniswap/v2-core@1.0.1`) and **`lib/v3-core`** (`e3589b19`, `@uniswap/v3-core@1.0.0`). Workspace `packages/v2-core` / `packages/v3-core` are **not** byte-identical (SPDX / extra files); `node scripts/compare-core-packages.mjs` reports diffs. UR imports only interfaces/libraries; v3 UR paths match official 1.0.0 when `lib/v3-core` is pinned.

**solmate:** must be `lib/solmate` @ `8d910d876f51` (git). A stale copy from `packages/permit2/lib/solmate` changes `SafeTransferLib.sol` and breaks **`yarn verify:mainnet-bytecode`** (~42 bytes). `solmate` is `GIT_ONLY_LIBS` (no permit2 fallback). `sync-mainnet-libs.mjs` auto-falls back to `https://github.com/transmissions11/solmate/archive/<sha>.zip` when `git fetch` fails (e.g. Windows SSL).

**Mainnet bytecode:** `contracts/` @ `e1848a7a` + pinned `lib/*` via **`yarn sync:mainnet`**. Run **`yarn verify:mainnet-bytecode`** after compile (expect **immutables masked match: yes**). Do not run full `yarn sync:libs` on mainnet track.
