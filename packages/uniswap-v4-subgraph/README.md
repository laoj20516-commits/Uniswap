# Uniswap V4 Subgraph

## Running Unit Tests

1. Install [Docker](https://docs.docker.com/get-docker/) if you don't have it already
2. Install postgres: `brew install postgresql`
3. `yarn run build:docker`
4. `yarn run test`

## Adding a new chain

The subgraph supports a new chain only after (1) adding it to `networks.json` and (2) adding runtime config to `src/utils/chains.ts`. The **network name must match The Graph’s supported networks** (see [Supported networks](https://thegraph.com/docs/en/developing/supported-networks/)). Contract **addresses and start blocks** should come from Uniswap’s deployment docs or block explorers.

### 1. Add the chain to `networks.json`

Add one top-level key per chain. The key is the **network name** (e.g. `mainnet`, `base`, `arbitrum-one`, `matic`). Each contract is optional; include only those deployed on that chain.

**Format:**

```json
  "<network-name>": {
    "PoolManager": { "address": "0x...", "startBlock": 12345678 },
    "PositionManager": { "address": "0x...", "startBlock": 12345680 },
    "ArrakisHookFactory": { "address": "0x...", "startBlock": 12345690 },
    "EulerSwapFactory": { "address": "0x...", "startBlock": 12345700 },
    "RewardsContract": { "address": "0x...", "startBlock": 12345710 }
  }
```

- **PoolManager** and **PositionManager** are required for core pools and positions.
- **ArrakisHookFactory**, **EulerSwapFactory**, **RewardsContract** are optional. If **RewardsContract** is `0x0000000000000000000000000000000000000000` with `startBlock: 0`, it is omitted when generating `subgraph.yaml`.

Use the exact contract names above; they correspond to the templates in `scripts/generate-subgraph.ts`.

### 2. Add runtime config in `src/utils/chains.ts`

- Define a new constant for the network name (e.g. `const MYCHAIN_NETWORK_NAME = 'mychain-mainnet'`).
- In `getSubgraphConfig()`, add an `else if (selectedNetwork == MYCHAIN_NETWORK_NAME)` block and return a `SubgraphConfig` with:
  - `poolManagerAddress`, `positionManagerAddress`
  - `stablecoinWrappedNativePoolId`, `stablecoinIsToken0`, `wrappedNativeAddress`
  - `minimumNativeLocked`, `stablecoinAddresses`, `whitelistTokens`
  - `tokenOverrides`, `poolsToSkip`, `poolMappings`, `nativeTokenDetails`

Addresses in `chains.ts` should match the deployment (lowercase is used in existing configs).

### 3. Generate `subgraph.yaml` for that network

After editing `networks.json` (and optionally `chains.ts`), generate the manifest:

```bash
yarn generate-subgraph <network-name>
```

Example:

```bash
yarn generate-subgraph base
yarn generate-subgraph mainnet
yarn generate-subgraph arbitrum-one
```

This overwrites `subgraph.yaml` with data sources for every contract listed for that network in `networks.json`. Each data source is built from the **contract templates** (PoolManager, PositionManager, ArrakisHookFactory, EulerSwapFactory, RewardsContract) and keeps the correct **event handlers** and **ABI** paths. The list of available networks is exactly the top-level keys in `networks.json`.

### 4. Deploy (e.g. to Alchemy)

```bash
yarn run deploy:alchemy -- <SUBGRAPH_NAME> --version-label <VERSION_LABEL> --deploy-key <DEPLOYMENT_KEY> --network <NETWORK_NAME>
```

---

## Generating subgraph.yaml from networks.json

`subgraph.yaml` is generated from `networks.json` so that **contract addresses and start blocks** stay in sync for a given network.

**Steps:**

1. Update `networks.json` for the target network (see “Adding a new chain” above).
2. Run:

   ```bash
   yarn generate-subgraph <network>
   ```

   Examples:

   ```bash
   yarn generate-subgraph mainnet
   yarn generate-subgraph arbitrum-one
   ```

This creates a new `subgraph.yaml` that:

- Uses the **contract templates** (PoolManager, PositionManager, ArrakisHookFactory, EulerSwapFactory, RewardsContract) defined in `scripts/generate-subgraph.ts`
- Adds one **data source** per contract in the chosen network’s entry in `networks.json`
- Keeps all **event handlers** and **ABI** paths for each contract type
- Skips **RewardsContract** when its address is `0x0`

Available networks are the top-level keys in `networks.json` (e.g. `mainnet`, `base`, `arbitrum-one`, `matic`, `sepolia`, `optimism`, `avalanche`, …).
