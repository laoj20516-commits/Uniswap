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

export type ArrakisHook = {
  __typename?: 'ArrakisHook';
  createdAtBlockNumber: Scalars['BigInt']['output'];
  createdAtTimestamp: Scalars['BigInt']['output'];
  id: Scalars['ID']['output'];
  module: Scalars['Bytes']['output'];
  pools: Array<Pool>;
  salt: Scalars['Bytes']['output'];
};

export type Bundle = {
  __typename?: 'Bundle';
  ethPriceUSD: Scalars['BigDecimal']['output'];
  id: Scalars['ID']['output'];
};

export type EulerSwapHook = {
  __typename?: 'EulerSwapHook';
  asset0: Scalars['String']['output'];
  asset1: Scalars['String']['output'];
  eulerAccount: Scalars['String']['output'];
  hook: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  pools: Array<Pool>;
};

export type HooksLookup = {
  __typename?: 'HooksLookup';
  eulerSwapHook: EulerSwapHook;
  id: Scalars['ID']['output'];
};

export type ModifyLiquidity = {
  __typename?: 'ModifyLiquidity';
  amount: Scalars['BigInt']['output'];
  amount0: Scalars['BigDecimal']['output'];
  amount1: Scalars['BigDecimal']['output'];
  amountUSD?: Maybe<Scalars['BigDecimal']['output']>;
  id: Scalars['ID']['output'];
  logIndex?: Maybe<Scalars['BigInt']['output']>;
  origin: Scalars['Bytes']['output'];
  pool: Pool;
  position?: Maybe<Position>;
  salt?: Maybe<Scalars['Bytes']['output']>;
  sender?: Maybe<Scalars['Bytes']['output']>;
  tickLower: Scalars['BigInt']['output'];
  tickUpper: Scalars['BigInt']['output'];
  timestamp: Scalars['BigInt']['output'];
  token0: Token;
  token1: Token;
  transaction: Transaction;
};

export type ModifyLiquidity_Filter = {
  pool?: InputMaybe<Scalars['ID']['input']>;
  timestamp_gt?: InputMaybe<Scalars['Int']['input']>;
  timestamp_lt?: InputMaybe<Scalars['Int']['input']>;
  token0?: InputMaybe<Scalars['ID']['input']>;
  token1?: InputMaybe<Scalars['ID']['input']>;
};

export type Pool = {
  __typename?: 'Pool';
  activeRewardsCampaign?: Maybe<RewardsCampaign>;
  arrakisHook?: Maybe<ArrakisHook>;
  collectedFeesToken0: Scalars['BigDecimal']['output'];
  collectedFeesToken1: Scalars['BigDecimal']['output'];
  collectedFeesUSD: Scalars['BigDecimal']['output'];
  createdAtBlockNumber: Scalars['BigInt']['output'];
  createdAtTimestamp: Scalars['BigInt']['output'];
  eulerSwapHook?: Maybe<EulerSwapHook>;
  feeTier: Scalars['BigInt']['output'];
  feesUSD: Scalars['BigDecimal']['output'];
  hooks: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  liquidity: Scalars['BigInt']['output'];
  liquidityProviderCount: Scalars['BigInt']['output'];
  modifyLiquiditys: Array<ModifyLiquidity>;
  observationIndex: Scalars['BigInt']['output'];
  poolDayData: Array<PoolDayData>;
  poolHourData: Array<PoolHourData>;
  poolId?: Maybe<Scalars['ID']['output']>;
  positions: Array<Position>;
  rewardsCampaigns: Array<RewardsCampaign>;
  sqrtPrice: Scalars['BigInt']['output'];
  swaps: Array<Swap>;
  tick?: Maybe<Scalars['BigInt']['output']>;
  tickSpacing: Scalars['BigInt']['output'];
  ticks: Array<Tick>;
  token0: Token;
  token0Price: Scalars['BigDecimal']['output'];
  token1: Token;
  token1Price: Scalars['BigDecimal']['output'];
  totalValueLockedETH: Scalars['BigDecimal']['output'];
  totalValueLockedToken0: Scalars['BigDecimal']['output'];
  totalValueLockedToken1: Scalars['BigDecimal']['output'];
  totalValueLockedUSD: Scalars['BigDecimal']['output'];
  totalValueLockedUSDUntracked: Scalars['BigDecimal']['output'];
  txCount: Scalars['BigInt']['output'];
  untrackedVolumeUSD: Scalars['BigDecimal']['output'];
  volumeToken0: Scalars['BigDecimal']['output'];
  volumeToken1: Scalars['BigDecimal']['output'];
  volumeUSD: Scalars['BigDecimal']['output'];
};


export type PoolRewardsCampaignsArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  where?: InputMaybe<RewardsCampaign_Filter>;
};

export type PoolDayData = {
  __typename?: 'PoolDayData';
  close: Scalars['BigDecimal']['output'];
  date: Scalars['Int']['output'];
  feesUSD: Scalars['BigDecimal']['output'];
  high: Scalars['BigDecimal']['output'];
  id: Scalars['ID']['output'];
  liquidity: Scalars['BigInt']['output'];
  low: Scalars['BigDecimal']['output'];
  open: Scalars['BigDecimal']['output'];
  pool: Pool;
  sqrtPrice: Scalars['BigInt']['output'];
  tick?: Maybe<Scalars['BigInt']['output']>;
  token0Price: Scalars['BigDecimal']['output'];
  token1Price: Scalars['BigDecimal']['output'];
  tvlUSD: Scalars['BigDecimal']['output'];
  txCount: Scalars['BigInt']['output'];
  volumeToken0: Scalars['BigDecimal']['output'];
  volumeToken1: Scalars['BigDecimal']['output'];
  volumeUSD: Scalars['BigDecimal']['output'];
};

export type PoolDayData_Filter = {
  pool?: InputMaybe<Scalars['ID']['input']>;
};

export type PoolHourData = {
  __typename?: 'PoolHourData';
  close: Scalars['BigDecimal']['output'];
  feesUSD: Scalars['BigDecimal']['output'];
  high: Scalars['BigDecimal']['output'];
  id: Scalars['ID']['output'];
  liquidity: Scalars['BigInt']['output'];
  low: Scalars['BigDecimal']['output'];
  open: Scalars['BigDecimal']['output'];
  periodStartUnix: Scalars['Int']['output'];
  pool: Pool;
  sqrtPrice: Scalars['BigInt']['output'];
  tick?: Maybe<Scalars['BigInt']['output']>;
  token0Price: Scalars['BigDecimal']['output'];
  token1Price: Scalars['BigDecimal']['output'];
  tvlUSD: Scalars['BigDecimal']['output'];
  txCount: Scalars['BigInt']['output'];
  volumeToken0: Scalars['BigDecimal']['output'];
  volumeToken1: Scalars['BigDecimal']['output'];
  volumeUSD: Scalars['BigDecimal']['output'];
};

export type PoolHourData_Filter = {
  pool?: InputMaybe<Scalars['ID']['input']>;
};

export type PoolManager = {
  __typename?: 'PoolManager';
  id: Scalars['ID']['output'];
  owner: Scalars['ID']['output'];
  poolCount: Scalars['BigInt']['output'];
  totalFeesETH: Scalars['BigDecimal']['output'];
  totalFeesUSD: Scalars['BigDecimal']['output'];
  totalValueLockedETH: Scalars['BigDecimal']['output'];
  totalValueLockedETHUntracked: Scalars['BigDecimal']['output'];
  totalValueLockedUSD: Scalars['BigDecimal']['output'];
  totalValueLockedUSDUntracked: Scalars['BigDecimal']['output'];
  totalVolumeETH: Scalars['BigDecimal']['output'];
  totalVolumeUSD: Scalars['BigDecimal']['output'];
  txCount: Scalars['BigInt']['output'];
  untrackedVolumeUSD: Scalars['BigDecimal']['output'];
};

export type Pool_Filter = {
  and?: InputMaybe<Array<Pool_Filter>>;
  id?: InputMaybe<Scalars['ID']['input']>;
  or?: InputMaybe<Array<Pool_Filter>>;
  token0?: InputMaybe<Scalars['Bytes']['input']>;
  token1?: InputMaybe<Scalars['Bytes']['input']>;
  totalValueLockedUSD_gt?: InputMaybe<Scalars['String']['input']>;
};

export type Position = {
  __typename?: 'Position';
  createdAtTimestamp: Scalars['BigInt']['output'];
  id: Scalars['ID']['output'];
  origin: Scalars['String']['output'];
  owner: Scalars['String']['output'];
  pool?: Maybe<Pool>;
  subscriptions: Array<Subscribe>;
  tokenId: Scalars['BigInt']['output'];
  transfers: Array<Transfer>;
  unsubscriptions: Array<Unsubscribe>;
};

export type Position_Filter = {
  owner?: InputMaybe<Scalars['String']['input']>;
};

export type Query = {
  __typename?: 'Query';
  bundles: Array<Bundle>;
  modifyLiquiditys: Array<ModifyLiquidity>;
  pool?: Maybe<Pool>;
  poolDayDatas: Array<PoolDayData>;
  poolHourDatas: Array<PoolHourData>;
  poolManagers: Array<PoolManager>;
  pools: Array<Pool>;
  position?: Maybe<Position>;
  positions: Array<Position>;
  swaps: Array<Swap>;
  ticks: Array<Tick>;
  uniswapDayDatas: Array<UniswapDayData>;
};


export type QueryBundlesArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryModifyLiquiditysArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  where?: InputMaybe<ModifyLiquidity_Filter>;
};


export type QueryPoolArgs = {
  id: Scalars['ID']['input'];
};


export type QueryPoolDayDatasArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  where?: InputMaybe<PoolDayData_Filter>;
};


export type QueryPoolHourDatasArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  where?: InputMaybe<PoolHourData_Filter>;
};


export type QueryPoolManagersArgs = {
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
  where?: InputMaybe<Pool_Filter>;
};


export type QueryPositionArgs = {
  id: Scalars['BigInt']['input'];
};


export type QueryPositionsArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  where?: InputMaybe<Position_Filter>;
};


export type QuerySwapsArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  where?: InputMaybe<Swap_Filter>;
};


export type QueryTicksArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  where?: InputMaybe<Tick_Filter>;
};


export type QueryUniswapDayDatasArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
};

export type RewardsCampaign = {
  __typename?: 'RewardsCampaign';
  boostedApr: Scalars['BigDecimal']['output'];
  createdAtBlockNumber: Scalars['BigInt']['output'];
  createdAtTimestamp: Scalars['BigInt']['output'];
  distributedRewards: Scalars['BigDecimal']['output'];
  endTimestamp?: Maybe<Scalars['BigInt']['output']>;
  id: Scalars['ID']['output'];
  pool: Pool;
  rewardToken?: Maybe<Scalars['String']['output']>;
  startTimestamp: Scalars['BigInt']['output'];
  status: Scalars['String']['output'];
  totalRewardAllocation: Scalars['BigDecimal']['output'];
  updatedAtBlockNumber: Scalars['BigInt']['output'];
  updatedAtTimestamp: Scalars['BigInt']['output'];
};

export type RewardsCampaign_Filter = {
  status?: InputMaybe<Scalars['String']['input']>;
};

export type Subscribe = {
  __typename?: 'Subscribe';
  address: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  logIndex: Scalars['BigInt']['output'];
  origin: Scalars['String']['output'];
  position: Position;
  timestamp: Scalars['BigInt']['output'];
  tokenId: Scalars['BigInt']['output'];
  transaction: Transaction;
};

export type Swap = {
  __typename?: 'Swap';
  amount0: Scalars['BigDecimal']['output'];
  amount1: Scalars['BigDecimal']['output'];
  amountUSD: Scalars['BigDecimal']['output'];
  id: Scalars['ID']['output'];
  logIndex?: Maybe<Scalars['BigInt']['output']>;
  origin: Scalars['Bytes']['output'];
  pool: Pool;
  sender: Scalars['Bytes']['output'];
  sqrtPriceX96: Scalars['BigInt']['output'];
  tick: Scalars['BigInt']['output'];
  timestamp: Scalars['BigInt']['output'];
  token0: Token;
  token1: Token;
  transaction: Transaction;
};

export type Swap_Filter = {
  pool?: InputMaybe<Scalars['ID']['input']>;
  timestamp_gt?: InputMaybe<Scalars['Int']['input']>;
  timestamp_lt?: InputMaybe<Scalars['Int']['input']>;
  token0?: InputMaybe<Scalars['ID']['input']>;
  token1?: InputMaybe<Scalars['ID']['input']>;
};

export type Tick = {
  __typename?: 'Tick';
  createdAtBlockNumber: Scalars['BigInt']['output'];
  createdAtTimestamp: Scalars['BigInt']['output'];
  id: Scalars['ID']['output'];
  liquidityGross: Scalars['BigInt']['output'];
  liquidityNet: Scalars['BigInt']['output'];
  pool: Pool;
  poolAddress?: Maybe<Scalars['String']['output']>;
  price0: Scalars['BigDecimal']['output'];
  price1: Scalars['BigDecimal']['output'];
  tickIdx: Scalars['BigInt']['output'];
};

export type Tick_Filter = {
  pool?: InputMaybe<Scalars['ID']['input']>;
};

export type Token = {
  __typename?: 'Token';
  decimals: Scalars['BigInt']['output'];
  derivedETH: Scalars['BigDecimal']['output'];
  feesUSD: Scalars['BigDecimal']['output'];
  id: Scalars['ID']['output'];
  name: Scalars['String']['output'];
  poolCount: Scalars['BigInt']['output'];
  priceUSD: Scalars['BigDecimal']['output'];
  symbol: Scalars['String']['output'];
  tokenDayData: Array<TokenDayData>;
  totalSupply: Scalars['BigInt']['output'];
  totalValueLocked: Scalars['BigDecimal']['output'];
  totalValueLockedUSD: Scalars['BigDecimal']['output'];
  totalValueLockedUSDUntracked: Scalars['BigDecimal']['output'];
  txCount: Scalars['BigInt']['output'];
  untrackedVolumeUSD: Scalars['BigDecimal']['output'];
  volume: Scalars['BigDecimal']['output'];
  volumeUSD: Scalars['BigDecimal']['output'];
  whitelistPools: Array<Pool>;
};

export type TokenDayData = {
  __typename?: 'TokenDayData';
  close: Scalars['BigDecimal']['output'];
  date: Scalars['Int']['output'];
  feesUSD: Scalars['BigDecimal']['output'];
  high: Scalars['BigDecimal']['output'];
  id: Scalars['ID']['output'];
  low: Scalars['BigDecimal']['output'];
  open: Scalars['BigDecimal']['output'];
  priceUSD: Scalars['BigDecimal']['output'];
  token: Token;
  totalValueLocked: Scalars['BigDecimal']['output'];
  totalValueLockedUSD: Scalars['BigDecimal']['output'];
  untrackedVolumeUSD: Scalars['BigDecimal']['output'];
  volume: Scalars['BigDecimal']['output'];
  volumeUSD: Scalars['BigDecimal']['output'];
};

export type TokenHourData = {
  __typename?: 'TokenHourData';
  close: Scalars['BigDecimal']['output'];
  feesUSD: Scalars['BigDecimal']['output'];
  high: Scalars['BigDecimal']['output'];
  id: Scalars['ID']['output'];
  low: Scalars['BigDecimal']['output'];
  open: Scalars['BigDecimal']['output'];
  periodStartUnix: Scalars['Int']['output'];
  priceUSD: Scalars['BigDecimal']['output'];
  token: Token;
  totalValueLocked: Scalars['BigDecimal']['output'];
  totalValueLockedUSD: Scalars['BigDecimal']['output'];
  untrackedVolumeUSD: Scalars['BigDecimal']['output'];
  volume: Scalars['BigDecimal']['output'];
  volumeUSD: Scalars['BigDecimal']['output'];
};

export type Transaction = {
  __typename?: 'Transaction';
  blockNumber: Scalars['BigInt']['output'];
  gasPrice: Scalars['BigInt']['output'];
  gasUsed: Scalars['BigInt']['output'];
  id: Scalars['ID']['output'];
  modifyLiquiditys: Array<Maybe<ModifyLiquidity>>;
  subscriptions: Array<Maybe<Subscribe>>;
  swaps: Array<Maybe<Swap>>;
  timestamp: Scalars['BigInt']['output'];
  transfers: Array<Maybe<Transfer>>;
  unsubscriptions: Array<Maybe<Unsubscribe>>;
};

export type Transfer = {
  __typename?: 'Transfer';
  from: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  logIndex: Scalars['BigInt']['output'];
  origin: Scalars['String']['output'];
  position: Position;
  timestamp: Scalars['BigInt']['output'];
  to: Scalars['String']['output'];
  tokenId: Scalars['BigInt']['output'];
  transaction: Transaction;
};

export type UniswapDayData = {
  __typename?: 'UniswapDayData';
  date: Scalars['Int']['output'];
  feesUSD: Scalars['BigDecimal']['output'];
  id: Scalars['ID']['output'];
  tvlUSD: Scalars['BigDecimal']['output'];
  txCount: Scalars['BigInt']['output'];
  volumeETH: Scalars['BigDecimal']['output'];
  volumeUSD: Scalars['BigDecimal']['output'];
  volumeUSDUntracked: Scalars['BigDecimal']['output'];
};

export type Unsubscribe = {
  __typename?: 'Unsubscribe';
  address: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  logIndex: Scalars['BigInt']['output'];
  origin: Scalars['String']['output'];
  position: Position;
  timestamp: Scalars['BigInt']['output'];
  tokenId: Scalars['BigInt']['output'];
  transaction: Transaction;
};

export type GetTopV4PoolsQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
}>;


export type GetTopV4PoolsQuery = { __typename?: 'Query', pools: Array<{ __typename?: 'Pool', id: string, createdAtTimestamp: any, feeTier: any, hooks: string, txCount: any, totalValueLockedToken0: any, totalValueLockedToken1: any, totalValueLockedUSD: any, volumeUSD: any, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any, priceUSD: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any, priceUSD: any } }> };

export type GetTopV4PoolsSimpleQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
}>;


export type GetTopV4PoolsSimpleQuery = { __typename?: 'Query', pools: Array<{ __typename?: 'Pool', id: string, createdAtTimestamp: any, feeTier: any, hooks: string, txCount: any, totalValueLockedToken0: any, totalValueLockedToken1: any, totalValueLockedUSD: any, volumeUSD: any, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } }> };

export type GetV4PoolQueryVariables = Exact<{
  poolId: Scalars['ID']['input'];
}>;


export type GetV4PoolQuery = { __typename?: 'Query', pool?: { __typename?: 'Pool', id: string, createdAtTimestamp: any, createdAtBlockNumber: any, feeTier: any, tickSpacing: any, hooks: string, txCount: any, totalValueLockedToken0: any, totalValueLockedToken1: any, totalValueLockedUSD: any, totalValueLockedETH: any, volumeUSD: any, feesUSD: any, liquidity: any, sqrtPrice: any, tick?: any | null, token0Price: any, token1Price: any, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any, totalSupply: any, priceUSD: any, derivedETH: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any, totalSupply: any, priceUSD: any, derivedETH: any } } | null };

export type GetV4PoolRewardsQueryVariables = Exact<{
  poolId: Scalars['ID']['input'];
}>;


export type GetV4PoolRewardsQuery = { __typename?: 'Query', pool?: { __typename?: 'Pool', id: string, activeRewardsCampaign?: { __typename?: 'RewardsCampaign', id: string, boostedApr: any, startTimestamp: any, endTimestamp?: any | null, totalRewardAllocation: any, distributedRewards: any, status: string, rewardToken?: string | null } | null, rewardsCampaigns: Array<{ __typename?: 'RewardsCampaign', id: string, boostedApr: any, startTimestamp: any, endTimestamp?: any | null, totalRewardAllocation: any, distributedRewards: any, status: string, rewardToken?: string | null }> } | null };

export type GetV4PoolsForTokenPairQueryVariables = Exact<{
  token0: Scalars['Bytes']['input'];
  token1: Scalars['Bytes']['input'];
}>;


export type GetV4PoolsForTokenPairQuery = { __typename?: 'Query', pools: Array<{ __typename?: 'Pool', id: string, createdAtTimestamp: any, feeTier: any, hooks: string, txCount: any, totalValueLockedToken0: any, totalValueLockedToken1: any, totalValueLockedUSD: any, volumeUSD: any, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } }> };

export type GetV4PoolDayDataQueryVariables = Exact<{
  poolId: Scalars['ID']['input'];
  days: Scalars['Int']['input'];
}>;


export type GetV4PoolDayDataQuery = { __typename?: 'Query', poolDayDatas: Array<{ __typename?: 'PoolDayData', id: string, date: number, volumeUSD: any, tvlUSD: any, sqrtPrice: any, tick?: any | null, token0Price: any, token1Price: any }> };

export type GetV4PoolHourDataQueryVariables = Exact<{
  poolId: Scalars['ID']['input'];
  hours: Scalars['Int']['input'];
}>;


export type GetV4PoolHourDataQuery = { __typename?: 'Query', poolHourDatas: Array<{ __typename?: 'PoolHourData', id: string, periodStartUnix: number, volumeUSD: any, tvlUSD: any, sqrtPrice: any, tick?: any | null, token0Price: any, token1Price: any }> };

export type GetV4PoolSwapsQueryVariables = Exact<{
  poolId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV4PoolSwapsQuery = { __typename?: 'Query', swaps: Array<{ __typename?: 'Swap', id: string, timestamp: any, amount0: any, amount1: any, amountUSD: any, sender: any, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };

export type GetV4PoolModifyLiquiditysQueryVariables = Exact<{
  poolId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV4PoolModifyLiquiditysQuery = { __typename?: 'Query', modifyLiquiditys: Array<{ __typename?: 'ModifyLiquidity', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, amount: any, sender?: any | null, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };

export type GetV4PoolTicksQueryVariables = Exact<{
  poolId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
}>;


export type GetV4PoolTicksQuery = { __typename?: 'Query', ticks: Array<{ __typename?: 'Tick', id: string, tickIdx: any, liquidityGross: any, liquidityNet: any, price0: any, price1: any }> };

export type GetV4AllSwapsQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
  timestampMin?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV4AllSwapsQuery = { __typename?: 'Query', swaps: Array<{ __typename?: 'Swap', id: string, timestamp: any, amount0: any, amount1: any, amountUSD: any, sender: any, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };

export type GetV4AllModifyLiquiditysQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
  timestampMin?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV4AllModifyLiquiditysQuery = { __typename?: 'Query', modifyLiquiditys: Array<{ __typename?: 'ModifyLiquidity', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, amount: any, sender?: any | null, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };

export type GetV4PositionQueryVariables = Exact<{
  tokenId: Scalars['BigInt']['input'];
}>;


export type GetV4PositionQuery = { __typename?: 'Query', position?: { __typename?: 'Position', id: string, tokenId: any, owner: string, origin: string, createdAtTimestamp: any } | null };

export type GetV4PositionMetaQueryVariables = Exact<{
  tokenId: Scalars['BigInt']['input'];
}>;


export type GetV4PositionMetaQuery = { __typename?: 'Query', position?: { __typename?: 'Position', id: string, tokenId: any, pool?: { __typename?: 'Pool', id: string, feeTier: any, token0: { __typename?: 'Token', id: string, symbol: string, name: string }, token1: { __typename?: 'Token', id: string, symbol: string, name: string } } | null } | null };

export type ListV4PositionsQueryVariables = Exact<{
  owner: Scalars['String']['input'];
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
}>;


export type ListV4PositionsQuery = { __typename?: 'Query', positions: Array<{ __typename?: 'Position', id: string, tokenId: any, owner: string, origin: string, createdAtTimestamp: any, pool?: { __typename?: 'Pool', id: string, poolId?: string | null, feeTier: any, hooks: string, sqrtPrice: any, tick?: any | null, totalValueLockedUSD: any, totalValueLockedToken0: any, totalValueLockedToken1: any, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } | null }> };

export type GetV4ProtocolVolumeQueryVariables = Exact<{
  days: Scalars['Int']['input'];
}>;


export type GetV4ProtocolVolumeQuery = { __typename?: 'Query', uniswapDayDatas: Array<{ __typename?: 'UniswapDayData', date: number, volumeUSD: any }> };

export type GetV4ProtocolStatsQueryVariables = Exact<{
  days: Scalars['Int']['input'];
}>;


export type GetV4ProtocolStatsQuery = { __typename?: 'Query', uniswapDayDatas: Array<{ __typename?: 'UniswapDayData', date: number, volumeUSD: any, tvlUSD: any }> };

export type GetV4PoolManagersAndBundlesEthQueryVariables = Exact<{
  first: Scalars['Int']['input'];
}>;


export type GetV4PoolManagersAndBundlesEthQuery = { __typename?: 'Query', poolManagers: Array<{ __typename?: 'PoolManager', id: string, poolCount: any, txCount: any, totalVolumeUSD: any }>, bundles: Array<{ __typename?: 'Bundle', id: string, ethPriceUSD: any }> };

export type GetTokenV4SwapsToken0QueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetTokenV4SwapsToken0Query = { __typename?: 'Query', swaps: Array<{ __typename?: 'Swap', id: string, timestamp: any, amount0: any, amount1: any, amountUSD: any, sender: any, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };

export type GetTokenV4SwapsToken1QueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetTokenV4SwapsToken1Query = { __typename?: 'Query', swaps: Array<{ __typename?: 'Swap', id: string, timestamp: any, amount0: any, amount1: any, amountUSD: any, sender: any, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };

export type GetTokenV4ModifyLiquidityToken0QueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetTokenV4ModifyLiquidityToken0Query = { __typename?: 'Query', modifyLiquiditys: Array<{ __typename?: 'ModifyLiquidity', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, amount: any, sender?: any | null, origin: any, tickLower: any, tickUpper: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };

export type GetTokenV4ModifyLiquidityToken1QueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetTokenV4ModifyLiquidityToken1Query = { __typename?: 'Query', modifyLiquiditys: Array<{ __typename?: 'ModifyLiquidity', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, amount: any, sender?: any | null, origin: any, tickLower: any, tickUpper: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };
