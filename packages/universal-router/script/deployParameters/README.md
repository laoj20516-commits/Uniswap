# Deployment Parameter Scripts

Foundry scripts that define **network-specific** `RouterParameters` for Universal Router deployment.
Aligned with [Uniswap/universal-router `script/deployParameters`](https://github.com/Uniswap/universal-router/tree/main/script/deployParameters).

## Add a new chain (production workflow)

### 1. Create chain config JSON

Copy the template and fill addresses from Uniswap protocol deployments on that chain:

```bash
cp script/deployParameters/chains/_template.chain.json script/deployParameters/chains/my-l2.chain.json
```

Required fields: `chainKey`, `pascalName`, `chainId`, `params.*` (upstream-track `RouterParameters` on UR `main`: includes `permissionsAdapterFactory` + `spokePool`), `unsupported`, optional `rpcUrl`.

The template ships addresses suitable for codegen. Change `chainKey` / `pascalName` / `chainId` / `rpcUrl` and replace every address for the target chain. Use `"UNSUPPORTED_PROTOCOL"` or zero addresses where a protocol is unavailable — codegen maps zeros via `DeployUniversalRouter.mapUnsupported`. Use `permissionsAdapterFactory: "0x000…0"` to disable permissioned v4 pools.

> **Track note:** This package is currently on the **upstream** track (`yarn sync:upstream`). Contracts match Uniswap UR `main` (6-field swaps, RouteSigner, Across `spokePool`). To return to mainnet bytecode pin `0x66a98…`, run `yarn sync:mainnet` then `verify:mainnet-bytecode`.

Standard init code hashes (mainnet V2/V3) are included; only change them if the chain uses a non-canonical factory bytecode.

### 2. Generate `Deploy*.s.sol` + wire tooling

```bash
yarn create:deploy-chain -- --config script/deployParameters/chains/my-l2.chain.json
```

This will:

- Write `script/deployParameters/DeployMyL2.s.sol`
- Update `scripts/deploy-addresses-networks.cjs` (chainId map)
- Append `foundry.toml` `[rpc_endpoints]` when `rpcUrl` is set
- Create `deploy-addresses/my-l2.json` placeholder
- Run `sync:deploy-scripts` → `package.json` `deploy:*` + root `turbo.json` tasks

### 3. Deploy (simulation / broadcast)

```bash
yarn deploy:my-l2
yarn deploy:my-l2 --broadcast   # requires PRIVATE_KEY + RPC
```

Or via Turbo:

```bash
turbo run deploy:my-l2 --filter=@laotl5342/universal-router
```

### 4. Record deployed router addresses

After a successful broadcast, update `deploy-addresses/<chainKey>.json` with `UniversalRouterV2` / `UniversalRouterV1_2_*` addresses, then:

```bash
yarn sync-deploy-addresses
```

## Sync from upstream Uniswap repo

Pull official `Deploy*.s.sol` files (includes `spokePool` / Across):

```bash
yarn sync:official-deploy-parameters
yarn sync:deploy-scripts
```

## Files

| Path | Purpose |
|------|---------|
| `Deploy*.s.sol` | Per-network `setUp()` → `RouterParameters` |
| `deploy-chain.template.sol.txt` | Solidity template for codegen |
| `chains/*.chain.json` | Machine-readable params + metadata |
| `../DeployUniversalRouter.s.sol` | Shared broadcast + `UnsupportedProtocol` mapping |

## Across `spokePool` + `permissionsAdapterFactory`

On Uniswap UR `main` / upstream track, `RouterParameters` includes:

- `permissionsAdapterFactory` — permissioned v4 pools (`address(0)` = disabled)
- `spokePool` — Across V4 (`ACROSS_V4_DEPOSIT_V3`); use `UNSUPPORTED_PROTOCOL` / zero when unavailable

The **mainnet** pin (`e1848a7a`) does **not** include these fields (matches deployed `0x66a98…`). Only use `yarn sync:mainnet` when you need bytecode verify against that deploy.
