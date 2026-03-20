# Curve volume subgraphs

### Overview

This repository contains the code and templates needed to deploy a subgraph
tracking the USD volume of Curve pools on all supported chains. It also tracks revenue and approximate USD prices of token exchanges.

It does not track liquidity events and some prices are approximated due to issues with the contracts' event params. For liquidity events and more accurate prices for underlying trades, check out the <a href="https://github.com/curvefi/volume-subgraphs/tree/lightweight">`lightweight` branch of the repository</a>.

The subgraph is based on the address provider contract which is located at `0x0000000022d53366457f9d5e68ec105046fc4383` on all chains.
The subgraph listens to the events on the address provider to track all added Stable Registry, Stable Factory, Crypto Registry and Crypto Factory contracts.
The registries and factories are then in turn tracked to track all new deployed or added pools.

The subgraphs are only as comprehensive as the address indexer and associated registries. If the
address indexer is not up to date, neither will the subgraph. If a non-factory pool is not added to a
registry, or if the registry itself is not added to the address provider, the pool will not be tracked by the
subgraph. Note that if the address of a registry or a factory is updated on the address provider contract the
subgraph will continue to track the old one (the new one will of course be tracked as well).

Currently supported chains:

- `mainnet (ethereum)`
- `avalanche`
- `fantom`
- `matic`
- `arbitrum`
- `xdai`
- `optimism`
- `aurora`
- `moonbeam`
- `celo`

### Deployment addresses

- Mainnet: <https://thegraph.com/hosted-service/subgraph/convex-community/volume-mainnet>
- xDAI: <https://thegraph.com/hosted-service/subgraph/convex-community/volume-xdai>
- Arbitrum: <https://thegraph.com/hosted-service/subgraph/convex-community/volume-arbitrum>
- Fantom: <https://thegraph.com/hosted-service/subgraph/convex-community/volume-fantom>
- Avalanche: <https://thegraph.com/hosted-service/subgraph/convex-community/volume-avalanche>e>
- Matic: <https://thegraph.com/hosted-service/subgraph/convex-community/volume-matic>c>
- Optimism: <https://thegraph.com/hosted-service/subgraph/convex-community/volume-optimism>m>
- Optimism: <https://thegraph.com/hosted-service/subgraph/convex-community/volume-optimism>m>
- Aurora: <https://thegraph.com/hosted-service/subgraph/convex-community/volume-aurora>a>
- Celo: <https://thegraph.com/hosted-service/subgraph/convex-community/volume-celo>


### Llamma & crvUSD

The `crvusd` repository tracks all of the crvUSD lending markets, including controllers, llammas, monetary policies and peg keepers.
The subgraph is deployed at the following address:
<https://thegraph.com/hosted-service/subgraph/convex-community/crvusd>

### Installation and deployment

Initial setup:

```
yarn install
yarn prepare
```

To deploy the subgraph for a specific chain:

```
yarn prepare:[chain]
yarn deploy:[chain]
```

After making changes, deploy to a staging address rather than the production subgraph using `stage`:

```
yarn prepare:[chain]
yarn stage:[chain]
```

Where `[chain]` is any of the chains listed above.
For instance, for mainnet:

```
yarn prepare:mainnet
yarn deploy:mainnet
```

**Note**: You may need to update the `package.json` file in `subgraphs/volume` to change the graph's deployment address.

#### 本地部署到 Graph Node (Local deploy)

在本仓库中可使用 `yarn deploy:local` 将 volume 子图部署到本地 Graph Node。Graph Node / IPFS 地址**统一由仓库根目录的环境配置文件**提供，无需每次传参：

- 在仓库根目录的 `.env.defaults`、`.env` 或 `.env.local` 中设置（后者覆盖前者）：
  - `GRAPH_NODE_LOCAL_URL`：Graph Node 查询 URL（默认 `http://localhost:8000`）
  - `IPFS_LOCAL_URL`：IPFS API URL（默认 `http://localhost:5001`）
- 也可使用 `GRAPH_NODE_URL` / `IPFS_URL`；若同时存在则 `*_LOCAL_*` 优先。
- 临时覆盖仍可使用命令行：`node deploy-local.mjs --graph-node-url=... --ipfs-url=...`

### Known limitations and configuration (constants)

The subgraphs are dependent on the address provider and registries for information about the pools, so the data will require both to be up to date.

The subgraph cannot always detect a lending pool or a metapool from events/ABI. **Always edit the template file** `packages/constants/index.template.ts` (not the mustache-generated `index.ts`), then run `yarn prepare:[chain]` so your changes are applied when building for that chain.

#### 1. UNKNOWN_METAPOOLS (non-factory metapools)

If a metapool is added to a registry but does not implement `base_pool()` (e.g. older factory metapools), the subgraph will not treat it as a metapool and data can be wrong.

**Fix:** In `packages/constants/index.template.ts`, add one line to `UNKNOWN_METAPOOLS`:

```ts
UNKNOWN_METAPOOLS.set(
  '0x<metapool_address_lowercase>',
  Address.fromString('0x<base_pool_address>')
)
```

Then run `yarn prepare:[chain]` for each chain that needs this pool.

#### 2. LENDING_POOLS (lending pools without `try_offpeg_fee_multiplier`)

If a lending pool is added to a registry but its ABI does not expose `try_offpeg_fee_multiplier`, the subgraph will not classify it as a lending pool and will not index it correctly.

**Fix:** In `packages/constants/index.template.ts`, append the pool address to the `LENDING_POOLS` array:

```ts
Address.fromString('0x<lending_pool_address>'),
```

Then run `yarn prepare:[chain]`.

#### 3. Forex pools (Chainlink / FOREX_ORACLES and FOREX_TOKENS)

Forex pools are auto-priced only when the pool is v2 **and** the token trades on a supported DEX. Otherwise the subgraph uses Chainlink (or similar) oracles.

**Fix:** In `packages/constants/index.template.ts`:

- **FOREX_ORACLES** (token/pool → oracle address): add a mapping from the LP token or pool id (lowercase) to the Chainlink aggregator address:
  `FOREX_ORACLES.set('<token_or_pool_id_lowercase>', Address.fromString('0x<oracle_address>'))`
- **FOREX_TOKENS**: add the token address (lowercase) to the `FOREX_TOKENS` array so the token is treated as a forex asset for pricing.

Then run `yarn prepare:[chain]` for the relevant chain(s).

### Available data

The following data can be queried from the subgraph

#### Volume

Trading volume in USD and token (token volume is most meaningful for stableswaps) per pool, by **hourly** (3600), **daily** (86400), or **weekly** (604800) period. Use the `swapVolumeSnapshots` entity and filter by `period`.

Sample queries:

**Hourly volume for a pool:**
```
{
  swapVolumeSnapshots(
    first: 1000,
    orderBy: timestamp,
    orderDirection: desc,
    where: {
      pool: "0xaa5a67c256e27a5d80712c51971408db3370927d",
      period: 3600,
      timestamp_gt: 1646045516
    }
  ) {
    volume
    volumeUSD
    amountSold
    amountBought
    amountSoldUSD
    amountBoughtUSD
    count
    timestamp
  }
}
```

**Daily volume:** use `period: 86400`. **Weekly volume:** use `period: 604800`.

#### Pool Base APR, TVL, and LP price

Daily snapshots expose the pool’s **virtual price**, **base APR** (from fee + rebase; raw growth), **rebase APR** (deductible), **TVL**, and **LP price in USD**. Fee-only APR for display can be computed as `baseApr - rebaseApr`.

- **Base APR** (raw): `(virtual_price_t - virtual_price_t-1) / virtual_price_t-1` (or xcp_profit–based for v2 pools).
- **Annualized APR (percent):** `((1 + dailyApr) ** 365 - 1) * 100`.

Sample query:

```
{
  dailyPoolSnapshots(
    first: 1000,
    orderBy: timestamp,
    orderDirection: desc,
    where: { pool: "0xaa5a67c256e27a5d80712c51971408db3370927d" }
  ) {
    virtualPrice
    lpPriceUSD
    tvl
    baseApr
    rebaseApr
    totalDailyFeesUSD
    lpFeesUSD
    adminFeesUSD
    timestamp
  }
}
```

#### Candles

**OHLC** data (USD-denominated) for all tracked pools. **Periods:** hourly (3600), daily (86400), weekly (604800). Price is **token1 in units of token0**. For pools with 3+ coins, specify **token0** and **token1** to get a single pair’s candle.

Sample query (single pair):

```
{
  candles(
    first: 1000,
    where: { pool: "0xb576491f1e6e5e62f1d8f26062ee822b40b0e0d4", period: 3600 },
    orderBy: timestamp,
    orderDirection: desc
  ) {
    period
    open
    close
    high
    low
    txs
    token0
    token1
    timestamp
  }
}
```

For **multi-coin pools** (e.g. tricrypto), specify the token pair. Example – ETH/BTC pair:

```
{
    candles (where: {pool: "0xd51a44d3fae010294c616388b506acda1bfaae46", token0: "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599", token1: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", period: 86400}, orderBy:timestamp orderDirection:desc) {
    period
    open
    close
    high
    low
    txs
    timestamp
  }
}
```

### Tests

Only basic sanity checks are currently available. Unit tests are still a WIP.

To run sanity checks:

`node subgraphs/volume/tests/sanity/checks.js`
