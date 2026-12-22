# permit2-sdk

TypeScript SDK for [Permit2](https://github.com/Uniswap/permit2) EIP-712 permits and on-chain allowance reads.

Aligned with official [Uniswap/sdks](https://github.com/Uniswap/sdks) `permit2-sdk` **main** / npm `@uniswap/permit2-sdk@1.4.0` (no npm dependency on the Solidity package).

## Upstream parity checklist

| Surface | Upstream source | Local |
|--------|-----------------|-------|
| Workspace contracts (UR SoT) | `Uniswap/permit2` @ `cc56ad0…` | `packages/permit2` — solc/`pragma` **0.8.17**, `solmate/src/...` imports |
| Nested forge contracts | `Uniswap/sdks` submodule @ `0ded3a98…` | `packages/permit2-sdk/permit2/` — `solmate/tokens/...` imports |
| SDK API | `Uniswap/sdks` `permit2-sdk` | `AllowanceTransfer`, `SignatureTransfer`, `AllowanceProvider`, `SignatureProvider`, `permit2Address` |
| Hash lock | `writeInterop` + `test/Permit2.t.sol` | same digests; MockERC20 CREATE2 `0xb972…`; Permit2 `0x79DE…` locally (`via_ir+optimizer`; upstream sdks `via_ir`-only → `0xf0ff…`) |

Official design: **no npm edge** between Solidity and TS; forge interop proves digests match the nested Permit2 deployment.

Two contract pins (same as upstream monorepo layout):

- **`packages/permit2`** — production / Universal Router pin (`cc56ad0`, newer import paths).
- **`permit2-sdk/permit2`** — forge closed-loop pin (`0ded3a98`), matching Uniswap/sdks submodule. Restore with `yarn sync:nested-permit2` only — never copy from `packages/permit2`.

## Three paths (team cheat sheet)

Full guardrails: [`.cursor/rules/permit2-three-pins.mdc`](../../.cursor/rules/permit2-three-pins.mdc). UR `lib/` sync tracks: [`universal-router/docs/sync-tracks.md`](../universal-router/docs/sync-tracks.md).

| Path | Pin | Use |
|------|-----|-----|
| `packages/permit2` | cc56ad0 | Edit Solidity; run `yarn workspace @laotl5342/permit2 test` |
| `universal-router/lib/permit2` | sync from above | UR compile only — `sync:mainnet-libs` or `sync:libs` (track-dependent) |
| `permit2-sdk/permit2` | 0ded3a98 | `yarn test:forge` only — restore with `yarn sync:nested-permit2` |

Mainnet deployed: `0x000000000022D473030F116dDEE9F6B43aC78BA3`. Interop CREATE2 (this package): `0x79DE…` — see [test/README.md](./test/README.md).

Intentional monorepo-only deltas (behavior unchanged):

- `src/utils/invariant.ts` — typed re-export of `tiny-invariant` for TS/Jest
- Jest `@jest/globals` imports in `*.test.ts`
- `abis/Permit2.abi.ts` + `generate:abi` (extra packaging)
- `SignatureProvider` RPC tests use mocked Permit2/`getBlock` (upstream hits live `FORK_URL`; same behaviors offline)
- `foundry.toml` sets `optimizer = true` (Foundry 1.3.x + solc 0.8.17 needs this with `via_ir` to avoid stack-too-deep)
- Yarn 4 + Jest + semantic-release kept (upstream moved to Bun + Changesets in 2026; monorepo tooling, no SDK effect)
- `tslib` stays in `dependencies` because `tsconfig.base.json` sets `importHelpers: true` (upstream lists it as a dev dependency)

Intentional behavior fixes over upstream (keep when re-syncing):

- `SignatureProvider.isPermitValid` / `validatePermit` take the signer `owner`: Permit2 keys `nonceBitmap` by owner, while upstream queries `permit.spender`. Breaking vs upstream signatures.
- `SignatureTransfer.getPermitData` with a witness returns `{ ...permit, witness }` instead of mutating the caller's `permit` via `Object.assign`. Digests unchanged.

```sh
yarn test:all   # unit + lint + interop digests + forge
```

## Local Development

### Run Unit Tests

- `yarn test` (or `yarn test:unit`) — includes full `SignatureProvider` coverage without `FORK_URL`

### Run Forge interop (SDK ↔ contracts)

Upstream steps (Uniswap/sdks README):

1. `yarn build`
2. `yarn interop`
3. `(cd permit2 && forge build)`
4. `forge test`

Local one-shot: `yarn test:forge` (same sequence; does not sync from `packages/permit2`).

Requires [Foundry](https://book.getfoundry.sh/) (`forge` on `PATH` or `FOUNDRY_BIN`).
