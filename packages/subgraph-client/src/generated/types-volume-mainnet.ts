export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
export type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
export type MakeOptional<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]?: Maybe<T[SubKey]> };
export type MakeMaybe<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]: Maybe<T[SubKey]> };
export type MakeEmpty<T extends { [key: string]: unknown }, K extends keyof T> = { [_ in K]?: never };
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string; }
  String: { input: string; output: string; }
  Boolean: { input: boolean; output: boolean; }
  Int: { input: number; output: number; }
  Float: { input: number; output: number; }
  BigDecimal: { input: any; output: any; }
  BigInt: { input: any; output: any; }
  Bytes: { input: any; output: any; }
  Int8: { input: any; output: any; }
  Timestamp: { input: any; output: any; }
};

export type BasePool = {
  __typename?: 'BasePool';
  /**  Base pool coin decimals  */
  coinDecimals: Array<Scalars['BigInt']['output']>;
  /**  Base pool coins  */
  coins: Array<Scalars['Bytes']['output']>;
  /**  Entity ID  */
  id: Scalars['ID']['output'];
};

export type Candle = {
  __typename?: 'Candle';
  /**  Close price  */
  close: Scalars['BigDecimal']['output'];
  /**  Highest price  */
  high: Scalars['BigDecimal']['output'];
  /**  Entity ID (time + period + srcToken + dstToken)  */
  id: Scalars['ID']['output'];
  /**  Last block included in the candle  */
  lastBlock: Scalars['BigInt']['output'];
  /**  Lowest price  */
  low: Scalars['BigDecimal']['output'];
  /**  Open price  */
  open: Scalars['BigDecimal']['output'];
  /**  Candle period: hourly (3600), daily (86400) or weekly (604800)  */
  period: Scalars['Int']['output'];
  /**  Pool ID  */
  pool: Pool;
  /**  Candle timestamp  */
  timestamp: Scalars['BigInt']['output'];
  /**  First asset address  */
  token0: Scalars['Bytes']['output'];
  /**  First asset volume  */
  token0TotalAmount: Scalars['BigDecimal']['output'];
  /**  Second asset address  */
  token1: Scalars['Bytes']['output'];
  /**  Second asset volume  */
  token1TotalAmount: Scalars['BigDecimal']['output'];
  /**  Number of transactions  */
  txs: Scalars['BigInt']['output'];
};

export type DailyPlatformSnapshot = {
  __typename?: 'DailyPlatformSnapshot';
  /**  Total admin fees collected (in USD)  */
  adminFeesUSD: Scalars['BigDecimal']['output'];
  /**  Entity ID  */
  id: Scalars['ID']['output'];
  /**  Total fees distributed to LPs (in USD)  */
  lpFeesUSD: Scalars['BigDecimal']['output'];
  /**  Snapshot timestamp  */
  timestamp: Scalars['BigInt']['output'];
  /**  Total fees collected (in USD)  */
  totalDailyFeesUSD: Scalars['BigDecimal']['output'];
};

export type DailyPoolSnapshot = {
  __typename?: 'DailyPoolSnapshot';
  /**  A factor  */
  A: Scalars['BigInt']['output'];
  /**  adjustment_step param for pools that support it */
  adjustmentStep?: Maybe<Scalars['BigInt']['output']>;
  /**  Pool admin fee value  */
  adminFee: Scalars['BigDecimal']['output'];
  /**  Value of fees paid to the DAO (in USD)   */
  adminFeesUSD: Scalars['BigDecimal']['output'];
  /**  allowed_extra_profit param for pools that support it */
  allowedExtraProfit?: Maybe<Scalars['BigInt']['output']>;
  /**  base APR from fees (annualized from daily variation)  */
  baseApr: Scalars['BigDecimal']['output'];
  /**  Pool fee value  */
  fee: Scalars['BigDecimal']['output'];
  /**  Fee gamma param for pools that support it */
  feeGamma?: Maybe<Scalars['BigInt']['output']>;
  /**  Gamma param for v2 pools */
  gamma?: Maybe<Scalars['BigInt']['output']>;
  /**  Entity ID  */
  id: Scalars['ID']['output'];
  /**  last_prices param for pools that support it */
  lastPrices: Array<Scalars['BigInt']['output']>;
  /**  last_prices_timestamp param for pools that support it */
  lastPricesTimestamp?: Maybe<Scalars['BigInt']['output']>;
  /**  Value of fees paid to the LPs (in USD)   */
  lpFeesUSD: Scalars['BigDecimal']['output'];
  /**  Pool LP token price (in USD)  */
  lpPriceUSD: Scalars['BigDecimal']['output'];
  /**  ma_half_time param for pools that support it */
  maHalfTime?: Maybe<Scalars['BigInt']['output']>;
  /**  Mid fee param for pools that support it */
  midFee?: Maybe<Scalars['BigInt']['output']>;
  /**  Total reserves (asset denomination, 18 decimals, same order as the pool's coins)  */
  normalizedReserves: Array<Scalars['BigInt']['output']>;
  /**  Off peg fee multiplier (for lending pools)  */
  offPegFeeMultiplier?: Maybe<Scalars['BigDecimal']['output']>;
  /**  Out fee param for pools that support it */
  outFee?: Maybe<Scalars['BigInt']['output']>;
  /**  Pool ID  */
  pool: Pool;
  /**  price_oracle param for pools that support it */
  priceOracle: Array<Scalars['BigInt']['output']>;
  /**  price_scale param for pools that support it */
  priceScale: Array<Scalars['BigInt']['output']>;
  /**  APR from rebase - if applicable (annualized from daily variation)  */
  rebaseApr: Scalars['BigDecimal']['output'];
  /**  Total reserves (asset and asset decimals denomination, same order as the pool's coins)  */
  reserves: Array<Scalars['BigInt']['output']>;
  /**  Total reserves (USD denomination, same order as the pool's coins)  */
  reservesUSD: Array<Scalars['BigDecimal']['output']>;
  /**  Snapshot timestamp  */
  timestamp: Scalars['BigInt']['output'];
  /**  Total value of fees collected (in USD)  */
  totalDailyFeesUSD: Scalars['BigDecimal']['output'];
  /**  Pool TVL (in USD)  */
  tvl: Scalars['BigDecimal']['output'];
  /**  Pool virtual price  */
  virtualPrice: Scalars['BigDecimal']['output'];
  /**  xcpProfit value  */
  xcpProfit: Scalars['BigDecimal']['output'];
  /**  xcpProfitA value  */
  xcpProfitA: Scalars['BigDecimal']['output'];
};

export type Factory = {
  __typename?: 'Factory';
  /**  Whether the factory is for crvUSD pools  */
  crvUsd: Scalars['Boolean']['output'];
  /**  Entity ID (Factory address)  */
  id: Scalars['ID']['output'];
  /**  Number of pools deployed by the Factory contract  */
  poolCount: Scalars['BigInt']['output'];
};

export type LiquidityVolumeSnapshot = {
  __typename?: 'LiquidityVolumeSnapshot';
  /**  Number of liquidity additions  */
  addCount: Scalars['BigInt']['output'];
  /**  Amounts of assets added to LP (same order as the pool's coins)  */
  amountAdded: Array<Scalars['BigDecimal']['output']>;
  /**  Amounts of assets removed from LP (same order as the pool's coins)  */
  amountRemoved: Array<Scalars['BigDecimal']['output']>;
  /**  Entity ID  */
  id: Scalars['ID']['output'];
  /**  Snapshot period: hourly (3600), daily (86400) or weekly (604800)  */
  period: Scalars['BigInt']['output'];
  /**  Pool ID  */
  pool: Pool;
  /**  Number of liquidity removals  */
  removeCount: Scalars['BigInt']['output'];
  /**  Snapshot timestamp  */
  timestamp: Scalars['BigInt']['output'];
  /**  Liquidity based volume (USD denomination)  */
  volumeUSD: Scalars['BigDecimal']['output'];
};

export type Platform = {
  __typename?: 'Platform';
  /**  Entity ID  */
  id: Scalars['ID']['output'];
  /**  Timestamp of the latest snapshot  */
  latestPoolSnapshot: Scalars['BigInt']['output'];
  /**  Addresses of all pools on the platform  */
  poolAddresses: Array<Scalars['Bytes']['output']>;
  /**  List of all pools  */
  pools: Array<Pool>;
};

export type Pool = {
  __typename?: 'Pool';
  /**  Pool contract address  */
  address: Scalars['Bytes']['output'];
  /**  Pool asset type (USD: 0, ETH: 1, BTC: 2, Other: 3, Crypto: 4)  */
  assetType: Scalars['Int']['output'];
  /**  Latest base APR (from trading fees)  */
  baseApr: Scalars['BigDecimal']['output'];
  /**  Base pool (for metapools)  */
  basePool: Scalars['Bytes']['output'];
  /**  Whether the pool uses int128 for coins (legacy contracts)  */
  c128: Scalars['Boolean']['output'];
  /**  Pool OHLC candle data  */
  candles?: Maybe<Array<Candle>>;
  /**  Pool coins decimals (same order as coins)  */
  coinDecimals: Array<Scalars['BigInt']['output']>;
  /**  Pool coins names (same order as coins)  */
  coinNames: Array<Scalars['String']['output']>;
  /**  Pool coins  */
  coins: Array<Scalars['Bytes']['output']>;
  /**  Pool creation block  */
  creationBlock: Scalars['BigInt']['output'];
  /**  Pool creation date  */
  creationDate: Scalars['BigInt']['output'];
  /**  Pool creation transaction hash  */
  creationTx: Scalars['Bytes']['output'];
  /**  Pool cumulative fees since inception (in USD) */
  cumulativeFeesUSD: Scalars['BigDecimal']['output'];
  /**  Pool cumulative volume since inception  */
  cumulativeVolume: Scalars['BigDecimal']['output'];
  /**  Pool cumulative volume since inception (in USD) */
  cumulativeVolumeUSD: Scalars['BigDecimal']['output'];
  /**  Daily pool attribute snapshot  */
  dailyPoolSnapshots?: Maybe<Array<DailyPoolSnapshot>>;
  /**  Entity ID  */
  id: Scalars['ID']['output'];
  /**  Whether one of the pool's assets is rebasing */
  isRebasing: Scalars['Boolean']['output'];
  /**  Whether the pool is a Curve v2 pool  */
  isV2: Scalars['Boolean']['output'];
  /**  LP Token contract address  */
  lpToken: Scalars['Bytes']['output'];
  /**  Whether the pool is a metapool or a plain pool  */
  metapool: Scalars['Boolean']['output'];
  /**  Pool name (from registry from LP token)  */
  name: Scalars['String']['output'];
  /**  Platform  */
  platform: Platform;
  /**  Pool type (for ABI variations)  */
  poolType: PoolType;
  /**  Pool prices from executed trades (internal use)  */
  prices?: Maybe<Array<PriceFeed>>;
  /**  Pool swaps  */
  swapEvents?: Maybe<Array<SwapEvent>>;
  /**  Pool swap volume snapshots  */
  swapVolumeSnapshots?: Maybe<Array<SwapVolumeSnapshot>>;
  /**  LP token symbol  */
  symbol: Scalars['String']['output'];
  /**  Latest virtual price  */
  virtualPrice: Scalars['BigDecimal']['output'];
};

export type PoolType =
  | 'CRVUSD'
  | 'CRYPTO_FACTORY'
  | 'LENDING'
  | 'METAPOOL_FACTORY'
  | 'REGISTRY_V1'
  | 'REGISTRY_V2'
  | 'STABLE_FACTORY'
  | 'TRICRYPTO_FACTORY';

export type PriceFeed = {
  __typename?: 'PriceFeed';
  /**  From token index  */
  fromIndex: Scalars['Int']['output'];
  /**  Entity ID (pool + srcToken + dstToken)  */
  id: Scalars['ID']['output'];
  /**  Was exchange underlying  */
  isUnderlying: Scalars['Boolean']['output'];
  /**  Last update block  */
  lastBlock: Scalars['BigInt']['output'];
  /**  Last update timestamp  */
  lastUpdated: Scalars['BigInt']['output'];
  /**  Pool ID  */
  pool: Pool;
  /**  Realized price  */
  price: Scalars['BigDecimal']['output'];
  /**  To token index  */
  toIndex: Scalars['Int']['output'];
  /**  First asset address  */
  token0: Scalars['Bytes']['output'];
  /**  Second asset address  */
  token1: Scalars['Bytes']['output'];
};

export type Query = {
  __typename?: 'Query';
  dailyPoolSnapshots: Array<DailyPoolSnapshot>;
  pools: Array<Pool>;
};


export type QueryDailyPoolSnapshotsArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryPoolsArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
};

export type Registry = {
  __typename?: 'Registry';
  /**  Entity ID (Registry address)  */
  id: Scalars['ID']['output'];
};

export type SwapEvent = {
  __typename?: 'SwapEvent';
  /**  Amount bought  */
  amountBought: Scalars['BigDecimal']['output'];
  /**  Amount bought (USD denomination)  */
  amountBoughtUSD: Scalars['BigDecimal']['output'];
  /**  Amount sold  */
  amountSold: Scalars['BigDecimal']['output'];
  /**  Amount sold (USD denomination)  */
  amountSoldUSD: Scalars['BigDecimal']['output'];
  /**  Even block  */
  block: Scalars['BigInt']['output'];
  /**  Buyer address  */
  buyer: Scalars['Bytes']['output'];
  /**  Transaction gas limit  */
  gasLimit: Scalars['BigInt']['output'];
  /**  Transaction gas used  */
  gasUsed: Scalars['BigInt']['output'];
  id: Scalars['ID']['output'];
  /**  Pool ID  */
  pool: Pool;
  /**  Snapshot timestamp  */
  timestamp: Scalars['BigInt']['output'];
  /**  Bought token address  */
  tokenBought: Scalars['Bytes']['output'];
  /**  Sold token address  */
  tokenSold: Scalars['Bytes']['output'];
  /**  Event transaction hash  */
  tx: Scalars['Bytes']['output'];
};

export type SwapVolumeSnapshot = {
  __typename?: 'SwapVolumeSnapshot';
  /**  Amount bought (token denomination, normalized decimals)  */
  amountBought: Scalars['BigDecimal']['output'];
  /**  Amount bought (USD denomination, normalized decimals)  */
  amountBoughtUSD: Scalars['BigDecimal']['output'];
  /**  Amount sold (token denomination, normalized decimals)  */
  amountSold: Scalars['BigDecimal']['output'];
  /**  Amount sold (USD denomination, normalized decimals)  */
  amountSoldUSD: Scalars['BigDecimal']['output'];
  /**  Number of swaps over the period  */
  count: Scalars['BigInt']['output'];
  /**  Entity ID  */
  id: Scalars['ID']['output'];
  /**  Snapshot period: hourly (3600), daily (86400) or weekly (604800)  */
  period: Scalars['BigInt']['output'];
  /**  Pool ID  */
  pool: Pool;
  /**  Snapshot timestamp  */
  timestamp: Scalars['BigInt']['output'];
  /**  Volume (token denomination)  */
  volume: Scalars['BigDecimal']['output'];
  /**  Volume (USD denomination)  */
  volumeUSD: Scalars['BigDecimal']['output'];
};

export type TokenSnapshot = {
  __typename?: 'TokenSnapshot';
  /**  Entity ID  */
  id: Scalars['ID']['output'];
  /**  Token price  */
  price: Scalars['BigDecimal']['output'];
  /**  Snapshot timestamp  */
  timestamp: Scalars['BigInt']['output'];
  /**  Token address  */
  token: Scalars['Bytes']['output'];
};

export type GetVolumeMainnetPoolsAndSnapshotsQueryVariables = Exact<{
  firstPools: Scalars['Int']['input'];
  firstSnapshots: Scalars['Int']['input'];
}>;


export type GetVolumeMainnetPoolsAndSnapshotsQuery = { __typename?: 'Query', pools: Array<{ __typename?: 'Pool', id: string, address: any, name: string, platform: { __typename?: 'Platform', id: string } }>, dailyPoolSnapshots: Array<{ __typename?: 'DailyPoolSnapshot', id: string, virtualPrice: any, lpPriceUSD: any, pool: { __typename?: 'Pool', id: string } }> };
