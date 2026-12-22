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

export type Bundle = {
  __typename?: 'Bundle';
  ethPriceUSD: Scalars['BigDecimal']['output'];
  id: Scalars['ID']['output'];
};

export type Burn = {
  __typename?: 'Burn';
  amount: Scalars['BigInt']['output'];
  amount0: Scalars['BigDecimal']['output'];
  amount1: Scalars['BigDecimal']['output'];
  amountUSD?: Maybe<Scalars['BigDecimal']['output']>;
  id: Scalars['ID']['output'];
  logIndex?: Maybe<Scalars['BigInt']['output']>;
  origin: Scalars['Bytes']['output'];
  owner?: Maybe<Scalars['Bytes']['output']>;
  pool: Pool;
  tickLower: Scalars['BigInt']['output'];
  tickUpper: Scalars['BigInt']['output'];
  timestamp: Scalars['BigInt']['output'];
  token0: Token;
  token1: Token;
  transaction: Transaction;
};

export type Burn_Filter = {
  pool?: InputMaybe<Scalars['ID']['input']>;
  timestamp_gt?: InputMaybe<Scalars['Int']['input']>;
  timestamp_lt?: InputMaybe<Scalars['Int']['input']>;
  token0?: InputMaybe<Scalars['ID']['input']>;
  token1?: InputMaybe<Scalars['ID']['input']>;
};

export type Collect = {
  __typename?: 'Collect';
  amount0: Scalars['BigDecimal']['output'];
  amount1: Scalars['BigDecimal']['output'];
  amountUSD?: Maybe<Scalars['BigDecimal']['output']>;
  id: Scalars['ID']['output'];
  logIndex?: Maybe<Scalars['BigInt']['output']>;
  owner?: Maybe<Scalars['Bytes']['output']>;
  pool: Pool;
  tickLower: Scalars['BigInt']['output'];
  tickUpper: Scalars['BigInt']['output'];
  timestamp: Scalars['BigInt']['output'];
  transaction: Transaction;
};

export type Factory = {
  __typename?: 'Factory';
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

export type FeeData = {
  __typename?: 'FeeData';
  buyFeeBps?: Maybe<Scalars['BigInt']['output']>;
  externalTransferFailed: Scalars['Boolean']['output'];
  feeTakenOnTransfer: Scalars['Boolean']['output'];
  id: Scalars['Bytes']['output'];
  lastUpdatedBlockNumber: Scalars['BigInt']['output'];
  lastUpdatedTimestamp: Scalars['BigInt']['output'];
  sellFeeBps?: Maybe<Scalars['BigInt']['output']>;
  sellReverted: Scalars['Boolean']['output'];
};

export type Flash = {
  __typename?: 'Flash';
  amount0: Scalars['BigDecimal']['output'];
  amount0Paid: Scalars['BigDecimal']['output'];
  amount1: Scalars['BigDecimal']['output'];
  amount1Paid: Scalars['BigDecimal']['output'];
  amountUSD: Scalars['BigDecimal']['output'];
  id: Scalars['ID']['output'];
  logIndex?: Maybe<Scalars['BigInt']['output']>;
  pool: Pool;
  recipient: Scalars['Bytes']['output'];
  sender: Scalars['Bytes']['output'];
  timestamp: Scalars['BigInt']['output'];
  transaction: Transaction;
};

export type Mint = {
  __typename?: 'Mint';
  amount: Scalars['BigInt']['output'];
  amount0: Scalars['BigDecimal']['output'];
  amount1: Scalars['BigDecimal']['output'];
  amountUSD?: Maybe<Scalars['BigDecimal']['output']>;
  id: Scalars['ID']['output'];
  logIndex?: Maybe<Scalars['BigInt']['output']>;
  origin: Scalars['Bytes']['output'];
  owner: Scalars['Bytes']['output'];
  pool: Pool;
  sender?: Maybe<Scalars['Bytes']['output']>;
  tickLower: Scalars['BigInt']['output'];
  tickUpper: Scalars['BigInt']['output'];
  timestamp: Scalars['BigInt']['output'];
  token0: Token;
  token1: Token;
  transaction: Transaction;
};

export type Mint_Filter = {
  pool?: InputMaybe<Scalars['ID']['input']>;
  timestamp_gt?: InputMaybe<Scalars['Int']['input']>;
  timestamp_lt?: InputMaybe<Scalars['Int']['input']>;
  token0?: InputMaybe<Scalars['ID']['input']>;
  token1?: InputMaybe<Scalars['ID']['input']>;
};

export type Pool = {
  __typename?: 'Pool';
  burns: Array<Burn>;
  collectedFeesToken0: Scalars['BigDecimal']['output'];
  collectedFeesToken1: Scalars['BigDecimal']['output'];
  collectedFeesUSD: Scalars['BigDecimal']['output'];
  collects: Array<Collect>;
  createdAtBlockNumber: Scalars['BigInt']['output'];
  createdAtTimestamp: Scalars['BigInt']['output'];
  feeTier: Scalars['BigInt']['output'];
  feesUSD: Scalars['BigDecimal']['output'];
  id: Scalars['Bytes']['output'];
  liquidity: Scalars['BigInt']['output'];
  liquidityProviderCount: Scalars['BigInt']['output'];
  mints: Array<Mint>;
  observationIndex: Scalars['BigInt']['output'];
  poolDayData: Array<PoolDayData>;
  poolHourData: Array<PoolHourData>;
  sqrtPrice: Scalars['BigInt']['output'];
  swaps: Array<Swap>;
  tick?: Maybe<Scalars['BigInt']['output']>;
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
  date_gt?: InputMaybe<Scalars['Int']['input']>;
  date_lt?: InputMaybe<Scalars['Int']['input']>;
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
  collectedFeesToken0: Scalars['BigDecimal']['output'];
  collectedFeesToken1: Scalars['BigDecimal']['output'];
  depositedToken0: Scalars['BigDecimal']['output'];
  depositedToken1: Scalars['BigDecimal']['output'];
  id: Scalars['ID']['output'];
  liquidity: Scalars['BigInt']['output'];
  owner: Scalars['String']['output'];
  pool: Pool;
  tickLower?: Maybe<Tick>;
  tickUpper?: Maybe<Tick>;
  token0: Token;
  token1: Token;
  tokenId: Scalars['BigInt']['output'];
  transaction: Transaction;
  withdrawnToken0: Scalars['BigDecimal']['output'];
  withdrawnToken1: Scalars['BigDecimal']['output'];
};

export type Position_Filter = {
  owner?: InputMaybe<Scalars['String']['input']>;
};

export type Query = {
  __typename?: 'Query';
  _meta: _Meta_;
  bundles: Array<Bundle>;
  burns: Array<Burn>;
  factories: Array<Factory>;
  feeData?: Maybe<FeeData>;
  mints: Array<Mint>;
  pool?: Maybe<Pool>;
  poolDayDatas: Array<PoolDayData>;
  poolHourDatas: Array<PoolHourData>;
  pools: Array<Pool>;
  position?: Maybe<Position>;
  positions: Array<Position>;
  swaps: Array<Swap>;
  ticks: Array<Tick>;
  token?: Maybe<Token>;
  tokenDayDatas: Array<TokenDayData>;
  tokens: Array<Token>;
  uniswapDayDatas: Array<UniswapDayData>;
};


export type QueryBundlesArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryBurnsArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  where?: InputMaybe<Burn_Filter>;
};


export type QueryFactoriesArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryFeeDataArgs = {
  id: Scalars['ID']['input'];
};


export type QueryMintsArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  where?: InputMaybe<Mint_Filter>;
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


export type QueryTokenArgs = {
  id: Scalars['ID']['input'];
};


export type QueryTokenDayDatasArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  where?: InputMaybe<TokenDayData_Filter>;
};


export type QueryTokensArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  where?: InputMaybe<Token_Filter>;
};


export type QueryUniswapDayDatasArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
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
  recipient: Scalars['Bytes']['output'];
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
  poolAddress: Scalars['Bytes']['output'];
  price0: Scalars['BigDecimal']['output'];
  price1: Scalars['BigDecimal']['output'];
  tickIdx: Scalars['BigInt']['output'];
};

export type Tick_Filter = {
  pool?: InputMaybe<Scalars['ID']['input']>;
  poolAddress?: InputMaybe<Scalars['ID']['input']>;
};

export type Token = {
  __typename?: 'Token';
  decimals: Scalars['BigInt']['output'];
  derivedETH: Scalars['BigDecimal']['output'];
  feesUSD: Scalars['BigDecimal']['output'];
  id: Scalars['Bytes']['output'];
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

export type TokenDayData_Filter = {
  token?: InputMaybe<Scalars['ID']['input']>;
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

export type Token_Filter = {
  totalValueLockedUSD_gt?: InputMaybe<Scalars['String']['input']>;
  volumeUSD_gt?: InputMaybe<Scalars['String']['input']>;
};

export type Transaction = {
  __typename?: 'Transaction';
  blockNumber: Scalars['BigInt']['output'];
  burns: Array<Maybe<Burn>>;
  collects: Array<Maybe<Collect>>;
  flashed: Array<Maybe<Flash>>;
  gasPrice: Scalars['BigInt']['output'];
  gasUsed: Scalars['BigInt']['output'];
  id: Scalars['ID']['output'];
  mints: Array<Maybe<Mint>>;
  swaps: Array<Maybe<Swap>>;
  timestamp: Scalars['BigInt']['output'];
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

export type _Block_ = {
  __typename?: '_Block_';
  number: Scalars['Int']['output'];
  timestamp: Scalars['Int']['output'];
};

export type _Meta_ = {
  __typename?: '_Meta_';
  block: _Block_;
};

export type GetTopPoolsQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
}>;


export type GetTopPoolsQuery = { __typename?: 'Query', pools: Array<{ __typename?: 'Pool', id: any, createdAtTimestamp: any, feeTier: any, txCount: any, totalValueLockedToken0: any, totalValueLockedToken1: any, totalValueLockedUSD: any, volumeUSD: any, liquidity: any, sqrtPrice: any, tick?: any | null, token0Price: any, token1Price: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any, priceUSD: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any, priceUSD: any } }> };

export type GetTopPoolsSimpleQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
}>;


export type GetTopPoolsSimpleQuery = { __typename?: 'Query', pools: Array<{ __typename?: 'Pool', id: any, createdAtTimestamp: any, feeTier: any, txCount: any, totalValueLockedToken0: any, totalValueLockedToken1: any, totalValueLockedUSD: any, volumeUSD: any, liquidity: any, sqrtPrice: any, tick?: any | null, token0Price: any, token1Price: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any } }> };

export type GetPoolTicksQueryVariables = Exact<{
  poolId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
}>;


export type GetPoolTicksQuery = { __typename?: 'Query', ticks: Array<{ __typename?: 'Tick', id: string, tickIdx: any, liquidityGross: any, liquidityNet: any, price0: any, price1: any }> };

export type GetPoolQueryVariables = Exact<{
  poolId: Scalars['ID']['input'];
}>;


export type GetPoolQuery = { __typename?: 'Query', pool?: { __typename?: 'Pool', id: any, createdAtTimestamp: any, createdAtBlockNumber: any, feeTier: any, txCount: any, totalValueLockedToken0: any, totalValueLockedToken1: any, totalValueLockedUSD: any, totalValueLockedETH: any, volumeUSD: any, feesUSD: any, liquidity: any, sqrtPrice: any, tick?: any | null, token0Price: any, token1Price: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any, totalSupply: any, priceUSD: any, derivedETH: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any, totalSupply: any, priceUSD: any, derivedETH: any } } | null };

export type GetPoolsForTokenPairQueryVariables = Exact<{
  token0: Scalars['Bytes']['input'];
  token1: Scalars['Bytes']['input'];
}>;


export type GetPoolsForTokenPairQuery = { __typename?: 'Query', pools: Array<{ __typename?: 'Pool', id: any, createdAtTimestamp: any, feeTier: any, txCount: any, totalValueLockedToken0: any, totalValueLockedToken1: any, totalValueLockedUSD: any, volumeUSD: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any } }> };

export type GetPoolsForPairQueryVariables = Exact<{
  token0: Scalars['Bytes']['input'];
  token1: Scalars['Bytes']['input'];
}>;


export type GetPoolsForPairQuery = { __typename?: 'Query', pools: Array<{ __typename?: 'Pool', id: any, feeTier: any, liquidity: any, sqrtPrice: any, tick?: any | null, token0Price: any, token1Price: any, totalValueLockedUSD: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any, priceUSD: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any, priceUSD: any } }> };

export type GetPoolDayDataQueryVariables = Exact<{
  poolId: Scalars['ID']['input'];
  days: Scalars['Int']['input'];
}>;


export type GetPoolDayDataQuery = { __typename?: 'Query', poolDayDatas: Array<{ __typename?: 'PoolDayData', id: string, date: number, volumeUSD: any, tvlUSD: any, sqrtPrice: any, tick?: any | null, token0Price: any, token1Price: any }> };

export type GetPoolHourDataQueryVariables = Exact<{
  poolId: Scalars['ID']['input'];
  hours: Scalars['Int']['input'];
}>;


export type GetPoolHourDataQuery = { __typename?: 'Query', poolHourDatas: Array<{ __typename?: 'PoolHourData', id: string, periodStartUnix: number, volumeUSD: any, tvlUSD: any, sqrtPrice: any, tick?: any | null, token0Price: any, token1Price: any }> };

export type GetPoolSwapsQueryVariables = Exact<{
  poolId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
}>;


export type GetPoolSwapsQuery = { __typename?: 'Query', swaps: Array<{ __typename?: 'Swap', id: string, timestamp: any, amount0: any, amount1: any, amountUSD: any, sender: any, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any } }> };

export type GetPoolMintsQueryVariables = Exact<{
  poolId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
}>;


export type GetPoolMintsQuery = { __typename?: 'Query', mints: Array<{ __typename?: 'Mint', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, owner: any, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any } }> };

export type GetPoolBurnsQueryVariables = Exact<{
  poolId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
}>;


export type GetPoolBurnsQuery = { __typename?: 'Query', burns: Array<{ __typename?: 'Burn', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, owner?: any | null, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any } }> };

export type GetV3AllSwapsQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
  timestampMin?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV3AllSwapsQuery = { __typename?: 'Query', swaps: Array<{ __typename?: 'Swap', id: string, timestamp: any, amount0: any, amount1: any, amountUSD: any, sender: any, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any } } }> };

export type GetV3AllMintsQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
  timestampMin?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV3AllMintsQuery = { __typename?: 'Query', mints: Array<{ __typename?: 'Mint', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, owner: any, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any } } }> };

export type GetV3AllBurnsQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
  timestampMin?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV3AllBurnsQuery = { __typename?: 'Query', burns: Array<{ __typename?: 'Burn', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, owner?: any | null, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any } } }> };

export type GetLatestBlockQueryVariables = Exact<{ [key: string]: never; }>;


export type GetLatestBlockQuery = { __typename?: 'Query', _meta: { __typename?: '_Meta_', block: { __typename?: '_Block_', number: number, timestamp: number } } };

export type GetV3PositionQueryVariables = Exact<{
  tokenId: Scalars['BigInt']['input'];
}>;


export type GetV3PositionQuery = { __typename?: 'Query', position?: { __typename?: 'Position', id: string, tokenId: any, owner: string, liquidity: any, depositedToken0: any, depositedToken1: any, withdrawnToken0: any, withdrawnToken1: any, collectedFeesToken0: any, collectedFeesToken1: any, pool: { __typename?: 'Pool', id: any, feeTier: any, liquidity: any, sqrtPrice: any, tick?: any | null, token0Price: any, token1Price: any, totalValueLockedToken0: any, totalValueLockedToken1: any, totalValueLockedUSD: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any, totalSupply: any, priceUSD: any, derivedETH: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any, totalSupply: any, priceUSD: any, derivedETH: any } }, tickLower?: { __typename?: 'Tick', tickIdx: any } | null, tickUpper?: { __typename?: 'Tick', tickIdx: any } | null, transaction: { __typename?: 'Transaction', id: string, timestamp: any } } | null };

export type ListV3PositionsQueryVariables = Exact<{
  owner: Scalars['String']['input'];
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
}>;


export type ListV3PositionsQuery = { __typename?: 'Query', positions: Array<{ __typename?: 'Position', id: string, tokenId: any, owner: string, liquidity: any, depositedToken0: any, depositedToken1: any, withdrawnToken0: any, withdrawnToken1: any, collectedFeesToken0: any, collectedFeesToken1: any, tickLower?: { __typename?: 'Tick', tickIdx: any } | null, tickUpper?: { __typename?: 'Tick', tickIdx: any } | null, pool: { __typename?: 'Pool', id: any, feeTier: any, sqrtPrice: any, tick?: any | null, totalValueLockedUSD: any, totalValueLockedToken0: any, totalValueLockedToken1: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any, totalSupply: any, priceUSD: any, derivedETH: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any, totalSupply: any, priceUSD: any, derivedETH: any } }, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, transaction: { __typename?: 'Transaction', timestamp: any, blockNumber: any } }> };

export type GetV3ProtocolVolumeQueryVariables = Exact<{
  days: Scalars['Int']['input'];
}>;


export type GetV3ProtocolVolumeQuery = { __typename?: 'Query', uniswapDayDatas: Array<{ __typename?: 'UniswapDayData', date: number, volumeUSD: any }> };

export type GetV3ProtocolStatsQueryVariables = Exact<{
  days: Scalars['Int']['input'];
}>;


export type GetV3ProtocolStatsQuery = { __typename?: 'Query', uniswapDayDatas: Array<{ __typename?: 'UniswapDayData', date: number, volumeUSD: any, tvlUSD: any }> };

export type GetV3FactoriesAndBundlesEthQueryVariables = Exact<{
  first: Scalars['Int']['input'];
}>;


export type GetV3FactoriesAndBundlesEthQuery = { __typename?: 'Query', factories: Array<{ __typename?: 'Factory', id: string, poolCount: any, txCount: any, totalVolumeUSD: any }>, bundles: Array<{ __typename?: 'Bundle', id: string, ethPriceUSD: any }> };

export type GetSwappableTokensQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
}>;


export type GetSwappableTokensQuery = { __typename?: 'Query', tokens: Array<{ __typename?: 'Token', id: any, symbol: string, name: string, decimals: any, totalValueLockedUSD: any, volumeUSD: any }> };

export type GetTokenTvlQueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
}>;


export type GetTokenTvlQuery = { __typename?: 'Query', token?: { __typename?: 'Token', id: any, totalValueLockedUSD: any, priceUSD: any } | null };

export type GetTokenExistsQueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
}>;


export type GetTokenExistsQuery = { __typename?: 'Query', token?: { __typename?: 'Token', id: any, totalValueLockedUSD: any } | null };

export type GetTokenTvlWithDerivedQueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
}>;


export type GetTokenTvlWithDerivedQuery = { __typename?: 'Query', token?: { __typename?: 'Token', id: any, totalValueLockedUSD: any, totalValueLocked: any, derivedETH: any } | null };

export type GetTokenDayDataQueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
  days: Scalars['Int']['input'];
}>;


export type GetTokenDayDataQuery = { __typename?: 'Query', tokenDayDatas: Array<{ __typename?: 'TokenDayData', id: string, date: number, volumeUSD: any, priceUSD: any, totalValueLockedUSD: any }> };

export type GetTokenDayDataSimpleQueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
  days: Scalars['Int']['input'];
}>;


export type GetTokenDayDataSimpleQuery = { __typename?: 'Query', tokenDayDatas: Array<{ __typename?: 'TokenDayData', id: string, date: number, volumeUSD: any, totalValueLockedUSD: any }> };

export type GetLatestTokenPriceQueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
}>;


export type GetLatestTokenPriceQuery = { __typename?: 'Query', tokenDayDatas: Array<{ __typename?: 'TokenDayData', id: string, date: number, priceUSD: any }> };

export type GetTokenQueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
}>;


export type GetTokenQuery = { __typename?: 'Query', token?: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any, totalSupply: any, priceUSD: any, derivedETH: any, totalValueLockedUSD: any, volumeUSD: any, feesUSD: any } | null };

export type GetTokenSimpleQueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
}>;


export type GetTokenSimpleQuery = { __typename?: 'Query', token?: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any, priceUSD: any, totalValueLockedUSD: any } | null };

export type GetTokenFeeDataQueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
}>;


export type GetTokenFeeDataQuery = { __typename?: 'Query', feeData?: { __typename?: 'FeeData', id: any, sellFeeBps?: any | null, buyFeeBps?: any | null, feeTakenOnTransfer: boolean, externalTransferFailed: boolean, sellReverted: boolean } | null };

export type GetTopTokensByVolumeQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
}>;


export type GetTopTokensByVolumeQuery = { __typename?: 'Query', tokens: Array<{ __typename?: 'Token', id: any, symbol: string, name: string, decimals: any, totalValueLockedUSD: any, volumeUSD: any, priceUSD: any, txCount: any }> };

export type GetTokenV3SwapsToken0QueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetTokenV3SwapsToken0Query = { __typename?: 'Query', swaps: Array<{ __typename?: 'Swap', id: string, timestamp: any, amount0: any, amount1: any, amountUSD: any, sender: any, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any } } }> };

export type GetTokenV3SwapsToken1QueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetTokenV3SwapsToken1Query = { __typename?: 'Query', swaps: Array<{ __typename?: 'Swap', id: string, timestamp: any, amount0: any, amount1: any, amountUSD: any, sender: any, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any } } }> };

export type GetTokenV3MintsToken0QueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetTokenV3MintsToken0Query = { __typename?: 'Query', mints: Array<{ __typename?: 'Mint', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, owner: any, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any } } }> };

export type GetTokenV3MintsToken1QueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetTokenV3MintsToken1Query = { __typename?: 'Query', mints: Array<{ __typename?: 'Mint', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, owner: any, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any } } }> };

export type GetTokenV3BurnsToken0QueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetTokenV3BurnsToken0Query = { __typename?: 'Query', burns: Array<{ __typename?: 'Burn', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, owner?: any | null, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any } } }> };

export type GetTokenV3BurnsToken1QueryVariables = Exact<{
  tokenId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetTokenV3BurnsToken1Query = { __typename?: 'Query', burns: Array<{ __typename?: 'Burn', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, owner?: any | null, origin: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pool: { __typename?: 'Pool', id: any, token0: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: any, symbol: string, name: string, decimals: any } } }> };
