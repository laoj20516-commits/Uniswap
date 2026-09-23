# Universal Router: two sync tracks

The monorepo keeps **two intentional lines** for `@laotl5342/universal-router`. Mixing them breaks bytecode verify and swap calldata.

| Track | On-chain target | `contracts/` | `lib/` | Swap calldata |
|-------|-----------------|-------------|--------|----------------|
| **mainnet** (default) | `0x66a9893cc07d91d95644aedd05d03f95e1dba8af` | `e1848a7a` | Git SHAs from that deploy | **5 fields** (`universalRouterVersion: '2.0'`) |
| **upstream** | Future deploys / UR main | `sync:official-contracts` | `yarn sync:libs` (workspace) | **6 fields** + RouteSigner |

State is stored in **`.ur-sync-track.json`** (gitignored). Scripts refuse unsafe combinations.

## CI / Turbo

From repo root (see `turbo.json` and `.github/workflows/hardhat-contracts-typecheck.yml`):

```bash
yarn turbo run build --filter=@laotl5342/universal-router
yarn turbo run verify:mainnet-bytecode --filter=@laotl5342/universal-router
# Combined gate: sync:mainnet (if needed) → compile → verify → turbo build/scan
yarn g:check:ur-mainnet
```

- **`build`** runs `compile` → `tsup` → **`scan:ur-encoding`** (uses whatever track is active)
- **`verify:mainnet-bytecode`** / **`check:ur-mainnet`** require track **`mainnet`** and an Ethereum RPC (`INFURA_API_KEY` / `MAINNET_RPC_URL`). On **upstream** they exit immediately with restore instructions — that refusal is intentional.
- **`check:ur-mainnet:restore`** / **`yarn g:check:ur-mainnet`**: leave upstream safely — `sync:mainnet` → compile (optimizer `44444444`) → verify vs `0x66a98…`
- Turbo **`compile`** does **not** auto-run `sync:mainnet`; call restore/gate when you need mainnet bytecode parity
- **`compile`** runs Hardhat always; **`forge build` is optional** (skipped when `forge` is not on PATH). Bytecode verify uses Hardhat artifacts + `scripts/mainnet-universal-router-immutable-references.json` when `out/` is missing. Install [Foundry](https://book.getfoundry.sh/getting-started/installation) or set **`FOUNDRY_BIN`** for full forge parity.
- **Optimizer:** Hardhat + `foundry.toml` switch with track — mainnet uses `44444444`; upstream uses official `runs=1` for `UniversalRouter` (EIP-170). Applied by **`sync:mainnet` / `sync:upstream`** and again by `yarn compile` (`sync-foundry-optimizer-for-track.cjs`).
- **V4 lib on mainnet track:** `yarn sync:mainnet` pins **`lib/v4-periphery`** / **`lib/v4-core`** to deploy SHAs; default **`yarn compile`** does **not** overlay workspace `packages/v4-periphery` (optional: `UR_OVERLAY_WORKSPACE_V4_PERIPHERY=1`).

Consumers (`apps/extension`, `backend`) typecheck against **`dist/*.d.ts`**; run UR **`build`** before `g:typecheck` when those paths change.

## Commands (from repo root)

### Production / mainnet alignment (default)

```bash
yarn workspace @laotl5342/universal-router sync:mainnet
yarn workspace @laotl5342/universal-router compile
yarn workspace @laotl5342/universal-router verify:mainnet-bytecode
# From upstream in one shot:
yarn workspace @laotl5342/universal-router check:ur-mainnet:restore
# Or repo root (restore + turbo build/scan):
yarn g:check:ur-mainnet
```

- **`compile`** does **not** call `sync:libs`.
- **`verify:mainnet-bytecode`** fails if track ≠ `mainnet` (use **`check:ur-mainnet:restore`** instead of hand-running sync).

### UR upstream / 6-field development

```bash
yarn workspace @laotl5342/universal-router sync:upstream
yarn workspace @laotl5342/universal-router compile:upstream
```

Do **not** expect `verify:mainnet-bytecode` to pass on this track.
When you need mainnet parity again: `yarn check:ur-mainnet:restore` (then `yarn sync:upstream` to return).

### Blocked action

```bash
# After sync:mainnet, this exits with an error:
yarn workspace @laotl5342/universal-router sync:libs
```

Use `sync:libs:force` only if you mean to switch lib/ to workspace copies (sets **upstream** track).

## Permit2 in `lib/` (third path — not the SDK nested pin)

UR imports **`lib/permit2`** (`permit2/=lib/permit2/`). It is a **sync copy of `packages/permit2`** (cc56ad0), not `packages/permit2-sdk/permit2` (0ded3a98).

| You changed | On **mainnet** track | On **upstream** track |
|-------------|----------------------|------------------------|
| `packages/permit2` | `sync:mainnet-libs` → `compile` | `sync:libs` → `compile` |
| TS Permit2 signing only | `@laotl5342/permit2-sdk` build (Hardhat ensures dist) | same |

**Do not** copy `packages/permit2` into `permit2-sdk/permit2` (use `yarn sync:nested-permit2` there). **Do not** hand-edit `lib/permit2`.

Three-path overview + decision tree: [permit2-sdk README](../permit2-sdk/README.md), [`.cursor/rules/permit2-three-pins.mdc`](../../.cursor/rules/permit2-three-pins.mdc).

## Encoding in this repo

`src/ur-sync-track.ts` reads `.ur-sync-track.json` and drives `swapUsesMinHopPriceX36()`:

| `universalRouterVersion` | Track | Swap ABI |
|--------------------------|-------|----------|
| `1.2` or `2.0` | any | **5 fields** (production APIs / mainnet `0x66a98…`) |
| omitted | `mainnet` | **5 fields** (Hardhat/Forge tests) |
| omitted | `upstream` | **6 fields** + empty `minHopPriceX36[]` when 5 args passed |

| Consumer | Planner / parser |
|----------|------------------|
| Backend `universalRouterEncodeService` | `@laotl5342/universal-router/planner`, version **2.0** → 5 fields |
| Extension UR txs | `parseUniversalRouterCalldataForExtension` → local parser first, 5-field |
| Hardhat integration tests | `test/integration-tests/shared/planner.ts` → **6 fields** on upstream (auto-pads `[]`); mainnet track uses 5-field contracts |

`yarn scan:ur-encoding` skips Solidity 5-param encodes under `packages/universal-router` when track is **mainnet**. On **upstream**, forge/Hardhat swap encodes must include `minHopPriceX36` / `uint256[]`.

## Bytecode verify note

On-chain code includes **immutable** addresses (WETH, Permit2, …). Local artifacts use `0x00` placeholders. Compare uses **immutables masked match** — not a source bug.
