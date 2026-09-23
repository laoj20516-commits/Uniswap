# permit2-sdk Forge interop tests

Forge tests prove that **TypeScript EIP-712 hashes** from this SDK match what the nested **`permit2/`** contracts accept on-chain. Same layout as [Uniswap/sdks `permit2-sdk/test`](https://github.com/Uniswap/sdks/tree/main/sdks/permit2-sdk/test).

## Layout

```
test/
├── Permit2.t.sol      # On-chain verification (reads interop.json digests)
├── interop.json       # EIP-712 struct hashes from the TS SDK (generated)
├── mock/
│   ├── MockERC20.sol
│   └── MockWitness.sol
└── README.md
```

Nested **`permit2/`** is pinned to [Uniswap/permit2 @ `0ded3a98`](https://github.com/Uniswap/permit2/commit/0ded3a98b83ccce4cf4eda7f7d4c974b1d6f09f9) (Uniswap/sdks submodule). Resync with:

```sh
yarn sync:nested-permit2
```

Nested `permit2/` must stay at **0ded3a98** — do not copy from workspace `packages/permit2` @ cc56ad0 (breaks remappings and CREATE2 interop).

Forge signing helpers for **`packages/permit2`** (UR production pin) live in `packages/permit2/test/utils/PermitSignature.sol`.

## How interop works

1. **`writeInterop.cjs`** (via `yarn interop`) builds `dist/`, then calls `AllowanceTransfer.hash` / `SignatureTransfer.hash`.
2. Output is written to **`test/interop.json`**.
3. **`Permit2.t.sol`** deploys `Permit2{salt:0}` + `MockERC20{salt:0}`, loads each digest, signs with `vm.sign`, and asserts on-chain acceptance.

### CREATE2 addresses

| Contract | Address | Notes |
|----------|---------|--------|
| MockERC20 | `0xb972…136eC` | Same as upstream sdks |
| Permit2 | `0x79DE…3C05` | Local: `foundry.toml` needs `via_ir + optimizer` (stack-too-deep otherwise). Upstream sdks uses `via_ir` only → `0xf0ff…` |

`writeInterop.cjs` must use the Permit2 address that matches **`test/Permit2.t.sol`** under this repo's forge profile.

## Commands

```sh
yarn test:forge    # build → nested permit2 forge build → interop → forge test
yarn test:interop  # build + regenerate interop.json only
yarn test:all      # unit + lint + interop + forge
```

Requires [Foundry](https://book.getfoundry.sh/) (`forge` on `PATH` or `FOUNDRY_BIN`).

## When to regenerate `interop.json`

Re-run `yarn interop` after changing:

- `src/allowanceTransfer.ts` or `src/signatureTransfer.ts`
- `writeInterop.cjs` fixture constants or `foundry.toml` compiler settings that change CREATE2 addresses

Commit updated `interop.json` with the SDK change.

## Related packages

| Package | Role |
|---------|------|
| **`permit2-sdk`** (here) | TS SDK + forge interop digest lock |
| **`packages/permit2`** | Production Permit2 (UR pin @ cc56ad0) |
| **`universal-router`** | Hardhat fork tests: `AllowanceTransfer.getPermitData` + local signer (`bob`) |
