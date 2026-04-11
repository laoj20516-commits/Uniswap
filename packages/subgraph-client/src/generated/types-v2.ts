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
  ethPrice: Scalars['BigDecimal']['output'];
  ethPriceUSD?: Maybe<Scalars['BigDecimal']['output']>;
  id: Scalars['ID']['output'];
  maticPriceUSD?: Maybe<Scalars['BigDecimal']['output']>;
  nativePriceUSD?: Maybe<Scalars['BigDecimal']['output']>;
};

export type Burn = {
  __typename?: 'Burn';
  amount0: Scalars['BigDecimal']['output'];
  amount1: Scalars['BigDecimal']['output'];
  amountUSD?: Maybe<Scalars['BigDecimal']['output']>;
  id: Scalars['ID']['output'];
  pair: Pair;
  sender?: Maybe<Scalars['Bytes']['output']>;
  timestamp: Scalars['BigInt']['output'];
  to?: Maybe<Scalars['Bytes']['output']>;
  transaction: Transaction;
};

export type Burn_Filter = {
  pair?: InputMaybe<Scalars['ID']['input']>;
  pair_in?: InputMaybe<Array<Scalars['ID']['input']>>;
  timestamp_gt?: InputMaybe<Scalars['Int']['input']>;
  timestamp_lt?: InputMaybe<Scalars['Int']['input']>;
};

export type Factory = {
  __typename?: 'Factory';
  id: Scalars['ID']['output'];
  poolCount: Scalars['BigInt']['output'];
  totalVolumeUSD: Scalars['BigDecimal']['output'];
  txCount: Scalars['BigInt']['output'];
};

export type LaunchedToken = {
  __typename?: 'LaunchedToken';
  creator: Scalars['Bytes']['output'];
  id: Scalars['ID']['output'];
  pair: Scalars['Bytes']['output'];
  token: Scalars['Bytes']['output'];
};

export type Mint = {
  __typename?: 'Mint';
  amount0: Scalars['BigDecimal']['output'];
  amount1: Scalars['BigDecimal']['output'];
  amountUSD?: Maybe<Scalars['BigDecimal']['output']>;
  id: Scalars['ID']['output'];
  pair: Pair;
  sender?: Maybe<Scalars['Bytes']['output']>;
  timestamp: Scalars['BigInt']['output'];
  to?: Maybe<Scalars['Bytes']['output']>;
  transaction: Transaction;
};

export type Mint_Filter = {
  pair?: InputMaybe<Scalars['ID']['input']>;
  pair_in?: InputMaybe<Array<Scalars['ID']['input']>>;
  timestamp_gt?: InputMaybe<Scalars['Int']['input']>;
  timestamp_lt?: InputMaybe<Scalars['Int']['input']>;
};

export type Pair = {
  __typename?: 'Pair';
  createdAtBlockNumber: Scalars['BigInt']['output'];
  createdAtTimestamp: Scalars['BigInt']['output'];
  id: Scalars['ID']['output'];
  liquidityProviderCount: Scalars['BigInt']['output'];
  pairHourData: Array<PairHourData>;
  reserve0: Scalars['BigDecimal']['output'];
  reserve1: Scalars['BigDecimal']['output'];
  reserveETH: Scalars['BigDecimal']['output'];
  reserveUSD: Scalars['BigDecimal']['output'];
  token0: Token;
  token0Price: Scalars['BigDecimal']['output'];
  token1: Token;
  token1Price: Scalars['BigDecimal']['output'];
  totalSupply: Scalars['BigDecimal']['output'];
  trackedReserveETH: Scalars['BigDecimal']['output'];
  txCount: Scalars['BigInt']['output'];
  untrackedVolumeUSD: Scalars['BigDecimal']['output'];
  volumeToken0: Scalars['BigDecimal']['output'];
  volumeToken1: Scalars['BigDecimal']['output'];
  volumeUSD: Scalars['BigDecimal']['output'];
};

export type PairDayData = {
  __typename?: 'PairDayData';
  dailyTxns: Scalars['BigInt']['output'];
  dailyVolumeToken0: Scalars['BigDecimal']['output'];
  dailyVolumeToken1: Scalars['BigDecimal']['output'];
  dailyVolumeUSD: Scalars['BigDecimal']['output'];
  date: Scalars['Int']['output'];
  id: Scalars['ID']['output'];
  pairAddress: Scalars['Bytes']['output'];
  reserve0: Scalars['BigDecimal']['output'];
  reserve1: Scalars['BigDecimal']['output'];
  reserveUSD: Scalars['BigDecimal']['output'];
  token0: Token;
  token0Price: Scalars['BigDecimal']['output'];
  token1: Token;
  token1Price: Scalars['BigDecimal']['output'];
  totalSupply?: Maybe<Scalars['BigDecimal']['output']>;
};

export type PairDayData_Filter = {
  pairAddress?: InputMaybe<Scalars['ID']['input']>;
};

export type PairHourData = {
  __typename?: 'PairHourData';
  hourStartUnix: Scalars['Int']['output'];
  hourlyTxns: Scalars['BigInt']['output'];
  hourlyVolumeToken0: Scalars['BigDecimal']['output'];
  hourlyVolumeToken1: Scalars['BigDecimal']['output'];
  hourlyVolumeUSD: Scalars['BigDecimal']['output'];
  id: Scalars['ID']['output'];
  pair: Pair;
  reserve0: Scalars['BigDecimal']['output'];
  reserve1: Scalars['BigDecimal']['output'];
  reserveUSD: Scalars['BigDecimal']['output'];
  totalSupply?: Maybe<Scalars['BigDecimal']['output']>;
};

export type PairTokenLookup = {
  __typename?: 'PairTokenLookup';
  id: Scalars['ID']['output'];
  pair: Pair;
};

export type Pair_Filter = {
  and?: InputMaybe<Array<Pair_Filter>>;
  or?: InputMaybe<Array<Pair_Filter>>;
  reserveUSD_gt?: InputMaybe<Scalars['String']['input']>;
  token0?: InputMaybe<Scalars['Bytes']['input']>;
  token1?: InputMaybe<Scalars['Bytes']['input']>;
};

export type Query = {
  __typename?: 'Query';
  bundles: Array<Bundle>;
  burns: Array<Burn>;
  factories: Array<Factory>;
  launchedTokens: Array<LaunchedToken>;
  mints: Array<Mint>;
  pair?: Maybe<Pair>;
  pairDayDatas: Array<PairDayData>;
  pairs: Array<Pair>;
  swaps: Array<Swap>;
  tokens: Array<Token>;
  uniswapDayDatas: Array<UniswapDayData>;
  uniswapFactories: Array<UniswapFactory>;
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


export type QueryLaunchedTokensArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryMintsArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  where?: InputMaybe<Mint_Filter>;
};


export type QueryPairArgs = {
  id: Scalars['ID']['input'];
};


export type QueryPairDayDatasArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  where?: InputMaybe<PairDayData_Filter>;
};


export type QueryPairsArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  where?: InputMaybe<Pair_Filter>;
};


export type QuerySwapsArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
  where?: InputMaybe<Swap_Filter>;
};


export type QueryTokensArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryUniswapDayDatasArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryUniswapFactoriesArgs = {
  first?: InputMaybe<Scalars['Int']['input']>;
  orderBy?: InputMaybe<Scalars['String']['input']>;
  orderDirection?: InputMaybe<Scalars['String']['input']>;
  skip?: InputMaybe<Scalars['Int']['input']>;
};

export type Swap = {
  __typename?: 'Swap';
  amount0In: Scalars['BigDecimal']['output'];
  amount0Out: Scalars['BigDecimal']['output'];
  amount1In: Scalars['BigDecimal']['output'];
  amount1Out: Scalars['BigDecimal']['output'];
  amountUSD: Scalars['BigDecimal']['output'];
  from: Scalars['Bytes']['output'];
  id: Scalars['ID']['output'];
  pair: Pair;
  sender: Scalars['Bytes']['output'];
  timestamp: Scalars['BigInt']['output'];
  to: Scalars['Bytes']['output'];
  transaction: Transaction;
};

export type Swap_Filter = {
  pair?: InputMaybe<Scalars['ID']['input']>;
  pair_in?: InputMaybe<Array<Scalars['ID']['input']>>;
  timestamp_gt?: InputMaybe<Scalars['Int']['input']>;
  timestamp_lt?: InputMaybe<Scalars['Int']['input']>;
};

export type Token = {
  __typename?: 'Token';
  decimals: Scalars['BigInt']['output'];
  derivedETH: Scalars['BigDecimal']['output'];
  hourArray: Array<Scalars['Int']['output']>;
  id: Scalars['ID']['output'];
  lastHourArchived: Scalars['BigInt']['output'];
  lastHourRecorded: Scalars['BigInt']['output'];
  lastMinuteArchived: Scalars['BigInt']['output'];
  lastMinuteRecorded: Scalars['BigInt']['output'];
  minuteArray: Array<Scalars['Int']['output']>;
  name: Scalars['String']['output'];
  pairBase: Array<Pair>;
  pairDayDataBase: Array<PairDayData>;
  pairDayDataQuote: Array<PairDayData>;
  pairQuote: Array<Pair>;
  priceUSD: Scalars['BigDecimal']['output'];
  symbol: Scalars['String']['output'];
  tokenDayData: Array<TokenDayData>;
  tokenHourData: Array<TokenHourData>;
  tokenMinuteData: Array<TokenMinuteData>;
  totalLiquidity: Scalars['BigDecimal']['output'];
  totalSupply: Scalars['BigInt']['output'];
  tradeVolume: Scalars['BigDecimal']['output'];
  tradeVolumeUSD: Scalars['BigDecimal']['output'];
  txCount: Scalars['BigInt']['output'];
  untrackedVolumeUSD: Scalars['BigDecimal']['output'];
};

export type TokenDayData = {
  __typename?: 'TokenDayData';
  dailyTxns: Scalars['BigInt']['output'];
  dailyVolumeETH: Scalars['BigDecimal']['output'];
  dailyVolumeToken: Scalars['BigDecimal']['output'];
  dailyVolumeUSD: Scalars['BigDecimal']['output'];
  date: Scalars['Int']['output'];
  id: Scalars['ID']['output'];
  priceUSD: Scalars['BigDecimal']['output'];
  token: Token;
  totalLiquidityETH: Scalars['BigDecimal']['output'];
  totalLiquidityToken: Scalars['BigDecimal']['output'];
  totalLiquidityUSD: Scalars['BigDecimal']['output'];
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

export type TokenMinuteData = {
  __typename?: 'TokenMinuteData';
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
  id: Scalars['ID']['output'];
  timestamp: Scalars['BigInt']['output'];
};

export type UniswapDayData = {
  __typename?: 'UniswapDayData';
  dailyVolumeETH: Scalars['BigDecimal']['output'];
  dailyVolumeUSD: Scalars['BigDecimal']['output'];
  dailyVolumeUntracked: Scalars['BigDecimal']['output'];
  date: Scalars['Int']['output'];
  id: Scalars['ID']['output'];
  totalLiquidityETH: Scalars['BigDecimal']['output'];
  totalLiquidityUSD: Scalars['BigDecimal']['output'];
  totalVolumeETH: Scalars['BigDecimal']['output'];
  totalVolumeUSD: Scalars['BigDecimal']['output'];
  tvlUSD?: Maybe<Scalars['BigDecimal']['output']>;
  txCount: Scalars['BigInt']['output'];
};

export type UniswapFactory = {
  __typename?: 'UniswapFactory';
  globalAgentTokenCount?: Maybe<Scalars['BigInt']['output']>;
  globalMinuteDataCount?: Maybe<Scalars['BigInt']['output']>;
  globalTransferCount?: Maybe<Scalars['BigInt']['output']>;
  id: Scalars['ID']['output'];
  pairCount: Scalars['Int']['output'];
  totalLiquidityETH: Scalars['BigDecimal']['output'];
  totalLiquidityUSD: Scalars['BigDecimal']['output'];
  totalVolumeETH: Scalars['BigDecimal']['output'];
  totalVolumeUSD: Scalars['BigDecimal']['output'];
  txCount: Scalars['BigInt']['output'];
  untrackedVolumeUSD: Scalars['BigDecimal']['output'];
};

export type User = {
  __typename?: 'User';
  id: Scalars['ID']['output'];
};

export type GetTopV2PairsQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
}>;


export type GetTopV2PairsQuery = { __typename?: 'Query', pairs: Array<{ __typename?: 'Pair', id: string, createdAtTimestamp: any, reserve0: any, reserve1: any, reserveUSD: any, volumeUSD: any, txCount: any, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any, priceUSD: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any, priceUSD: any } }> };

export type GetTopV2PairsSimpleQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
}>;


export type GetTopV2PairsSimpleQuery = { __typename?: 'Query', pairs: Array<{ __typename?: 'Pair', id: string, createdAtTimestamp: any, reserve0: any, reserve1: any, reserveUSD: any, volumeUSD: any, txCount: any, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } }> };

export type GetV2PairQueryVariables = Exact<{
  pairId: Scalars['ID']['input'];
}>;


export type GetV2PairQuery = { __typename?: 'Query', pair?: { __typename?: 'Pair', id: string, createdAtTimestamp: any, createdAtBlockNumber: any, reserve0: any, reserve1: any, reserveUSD: any, reserveETH: any, volumeUSD: any, txCount: any, token0Price: any, token1Price: any, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any, totalSupply: any, priceUSD: any, derivedETH: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any, totalSupply: any, priceUSD: any, derivedETH: any } } | null };

export type GetV2PairsForTokenPairQueryVariables = Exact<{
  token0: Scalars['Bytes']['input'];
  token1: Scalars['Bytes']['input'];
}>;


export type GetV2PairsForTokenPairQuery = { __typename?: 'Query', pairs: Array<{ __typename?: 'Pair', id: string, createdAtTimestamp: any, reserve0: any, reserve1: any, reserveUSD: any, volumeUSD: any, txCount: any, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } }> };

export type GetV2PairsForPairQueryVariables = Exact<{
  token0: Scalars['Bytes']['input'];
  token1: Scalars['Bytes']['input'];
}>;


export type GetV2PairsForPairQuery = { __typename?: 'Query', pairs: Array<{ __typename?: 'Pair', id: string, reserve0: any, reserve1: any, reserveUSD: any, totalSupply: any, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } }> };

export type GetV2PairDayDataQueryVariables = Exact<{
  pairId: Scalars['ID']['input'];
  days: Scalars['Int']['input'];
}>;


export type GetV2PairDayDataQuery = { __typename?: 'Query', pairDayDatas: Array<{ __typename?: 'PairDayData', id: string, date: number, dailyVolumeUSD: any, reserveUSD: any, reserve0: any, reserve1: any, token0Price: any, token1Price: any }> };

export type GetV2PairSwapsQueryVariables = Exact<{
  pairId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV2PairSwapsQuery = { __typename?: 'Query', swaps: Array<{ __typename?: 'Swap', id: string, timestamp: any, amount0In: any, amount1In: any, amount0Out: any, amount1Out: any, amountUSD: any, sender: any, from: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pair: { __typename?: 'Pair', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };

export type GetV2PairMintsQueryVariables = Exact<{
  pairId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV2PairMintsQuery = { __typename?: 'Query', mints: Array<{ __typename?: 'Mint', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, sender?: any | null, to?: any | null, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pair: { __typename?: 'Pair', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };

export type GetV2PairBurnsQueryVariables = Exact<{
  pairId: Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV2PairBurnsQuery = { __typename?: 'Query', burns: Array<{ __typename?: 'Burn', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, sender?: any | null, to?: any | null, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pair: { __typename?: 'Pair', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };

export type GetV2AllSwapsQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
  timestampMin?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV2AllSwapsQuery = { __typename?: 'Query', swaps: Array<{ __typename?: 'Swap', id: string, timestamp: any, amount0In: any, amount1In: any, amount0Out: any, amount1Out: any, amountUSD: any, sender: any, from: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pair: { __typename?: 'Pair', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };

export type GetV2AllMintsQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
  timestampMin?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV2AllMintsQuery = { __typename?: 'Query', mints: Array<{ __typename?: 'Mint', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, sender?: any | null, to?: any | null, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pair: { __typename?: 'Pair', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };

export type GetV2AllBurnsQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
  timestampMin?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV2AllBurnsQuery = { __typename?: 'Query', burns: Array<{ __typename?: 'Burn', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, sender?: any | null, to?: any | null, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pair: { __typename?: 'Pair', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };

export type GetV2PositionQueryVariables = Exact<{
  pairId: Scalars['ID']['input'];
}>;


export type GetV2PositionQuery = { __typename?: 'Query', pair?: { __typename?: 'Pair', id: string, reserve0: any, reserve1: any, reserveUSD: any, reserveETH: any, totalSupply: any, createdAtTimestamp: any, createdAtBlockNumber: any, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any, totalSupply: any, priceUSD: any, derivedETH: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any, totalSupply: any, priceUSD: any, derivedETH: any } } | null };

export type ListV2PositionsQueryVariables = Exact<{
  first: Scalars['Int']['input'];
  skip: Scalars['Int']['input'];
  orderBy: Scalars['String']['input'];
  orderDirection: Scalars['String']['input'];
}>;


export type ListV2PositionsQuery = { __typename?: 'Query', pairs: Array<{ __typename?: 'Pair', id: string, reserve0: any, reserve1: any, reserveUSD: any, reserveETH: any, totalSupply: any, createdAtTimestamp: any, createdAtBlockNumber: any, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any, totalSupply: any, priceUSD: any, derivedETH: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any, totalSupply: any, priceUSD: any, derivedETH: any } }> };

export type GetV2ProtocolVolumeQueryVariables = Exact<{
  days: Scalars['Int']['input'];
}>;


export type GetV2ProtocolVolumeQuery = { __typename?: 'Query', uniswapDayDatas: Array<{ __typename?: 'UniswapDayData', date: number, dailyVolumeUSD: any }> };

export type GetV2ProtocolStatsQueryVariables = Exact<{
  days: Scalars['Int']['input'];
}>;


export type GetV2ProtocolStatsQuery = { __typename?: 'Query', uniswapDayDatas: Array<{ __typename?: 'UniswapDayData', date: number, dailyVolumeUSD: any, tvlUSD?: any | null }> };

export type GetV2FactoriesAndBundlesEthQueryVariables = Exact<{
  first: Scalars['Int']['input'];
}>;


export type GetV2FactoriesAndBundlesEthQuery = { __typename?: 'Query', factories: Array<{ __typename?: 'Factory', id: string, poolCount: any, txCount: any, totalVolumeUSD: any }>, bundles: Array<{ __typename?: 'Bundle', id: string, ethPriceUSD?: any | null }> };

export type GetV2FactoriesAndBundlesNativeQueryVariables = Exact<{
  first: Scalars['Int']['input'];
}>;


export type GetV2FactoriesAndBundlesNativeQuery = { __typename?: 'Query', factories: Array<{ __typename?: 'Factory', id: string, poolCount: any, txCount: any, totalVolumeUSD: any }>, bundles: Array<{ __typename?: 'Bundle', id: string, nativePriceUSD?: any | null }> };

export type GetV2FactoriesAndBundlesMaticQueryVariables = Exact<{
  first: Scalars['Int']['input'];
}>;


export type GetV2FactoriesAndBundlesMaticQuery = { __typename?: 'Query', factories: Array<{ __typename?: 'Factory', id: string, poolCount: any, txCount: any, totalVolumeUSD: any }>, bundles: Array<{ __typename?: 'Bundle', id: string, maticPriceUSD?: any | null }> };

export type GetV2UniswapFactoriesAndBundlesEthQueryVariables = Exact<{
  first: Scalars['Int']['input'];
}>;


export type GetV2UniswapFactoriesAndBundlesEthQuery = { __typename?: 'Query', uniswapFactories: Array<{ __typename?: 'UniswapFactory', id: string, pairCount: number, totalVolumeUSD: any, totalVolumeETH: any }>, bundles: Array<{ __typename?: 'Bundle', id: string, ethPriceUSD?: any | null }> };

export type GetV2UniswapFactoriesAndBundlesNativeQueryVariables = Exact<{
  first: Scalars['Int']['input'];
}>;


export type GetV2UniswapFactoriesAndBundlesNativeQuery = { __typename?: 'Query', uniswapFactories: Array<{ __typename?: 'UniswapFactory', id: string, pairCount: number, totalVolumeUSD: any, totalVolumeETH: any }>, bundles: Array<{ __typename?: 'Bundle', id: string, nativePriceUSD?: any | null }> };

export type GetV2UniswapFactoriesAndBundlesMaticQueryVariables = Exact<{
  first: Scalars['Int']['input'];
}>;


export type GetV2UniswapFactoriesAndBundlesMaticQuery = { __typename?: 'Query', uniswapFactories: Array<{ __typename?: 'UniswapFactory', id: string, pairCount: number, totalVolumeUSD: any, totalVolumeETH: any }>, bundles: Array<{ __typename?: 'Bundle', id: string, maticPriceUSD?: any | null }> };

export type GetV2UniswapFactoriesAndTokensQueryVariables = Exact<{
  firstFactories: Scalars['Int']['input'];
  firstTokens: Scalars['Int']['input'];
}>;


export type GetV2UniswapFactoriesAndTokensQuery = { __typename?: 'Query', uniswapFactories: Array<{ __typename?: 'UniswapFactory', id: string, pairCount: number, totalVolumeUSD: any, totalVolumeETH: any }>, tokens: Array<{ __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }> };

export type GetV2UniBaseFactoriesAndLaunchedTokensQueryVariables = Exact<{
  firstFactories: Scalars['Int']['input'];
  firstLaunchedTokens: Scalars['Int']['input'];
}>;


export type GetV2UniBaseFactoriesAndLaunchedTokensQuery = { __typename?: 'Query', uniswapFactories: Array<{ __typename?: 'UniswapFactory', id: string, globalMinuteDataCount?: any | null, globalTransferCount?: any | null, globalAgentTokenCount?: any | null }>, launchedTokens: Array<{ __typename?: 'LaunchedToken', id: string, token: any, pair: any, creator: any }> };

export type GetTokenV2PairsToken0QueryVariables = Exact<{
  tokenId: Scalars['Bytes']['input'];
  first: Scalars['Int']['input'];
}>;


export type GetTokenV2PairsToken0Query = { __typename?: 'Query', pairs: Array<{ __typename?: 'Pair', id: string, reserveUSD: any, volumeUSD: any, txCount: any, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } }> };

export type GetTokenV2PairsToken1QueryVariables = Exact<{
  tokenId: Scalars['Bytes']['input'];
  first: Scalars['Int']['input'];
}>;


export type GetTokenV2PairsToken1Query = { __typename?: 'Query', pairs: Array<{ __typename?: 'Pair', id: string, reserveUSD: any, volumeUSD: any, txCount: any, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } }> };

export type GetV2PairsSwapsBatchQueryVariables = Exact<{
  pairIds: Array<Scalars['ID']['input']> | Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV2PairsSwapsBatchQuery = { __typename?: 'Query', swaps: Array<{ __typename?: 'Swap', id: string, timestamp: any, amount0In: any, amount1In: any, amount0Out: any, amount1Out: any, amountUSD: any, sender: any, from: any, to: any, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pair: { __typename?: 'Pair', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };

export type GetV2PairsMintsBatchQueryVariables = Exact<{
  pairIds: Array<Scalars['ID']['input']> | Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV2PairsMintsBatchQuery = { __typename?: 'Query', mints: Array<{ __typename?: 'Mint', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, sender?: any | null, to?: any | null, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pair: { __typename?: 'Pair', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };

export type GetV2PairsBurnsBatchQueryVariables = Exact<{
  pairIds: Array<Scalars['ID']['input']> | Scalars['ID']['input'];
  first: Scalars['Int']['input'];
  timestampCursor?: InputMaybe<Scalars['Int']['input']>;
}>;


export type GetV2PairsBurnsBatchQuery = { __typename?: 'Query', burns: Array<{ __typename?: 'Burn', id: string, timestamp: any, amount0: any, amount1: any, amountUSD?: any | null, sender?: any | null, to?: any | null, transaction: { __typename?: 'Transaction', id: string, timestamp: any }, pair: { __typename?: 'Pair', id: string, token0: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any }, token1: { __typename?: 'Token', id: string, symbol: string, name: string, decimals: any } } }> };
