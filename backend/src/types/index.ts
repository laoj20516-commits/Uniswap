/**
 * Unified Type Exports
 *
 * This file provides a centralized export point for all types used across the server.
 * Import types from this file for consistency and easier refactoring.
 *
 * Usage:
 *   import type { Chain, LocalTokenDataSource, GetSwappableTokensResponse } from '../types/index.js'
 *   import { ChainId, SafetyLevel } from '../types/index.js'
 */

// Re-export Chain from canonical chain types (GqlChainId also in chain.js)
export { Chain, type GqlChainId } from './chain.js'
// Re-export GraphQL Scalars (backend-local definition, matches types-and-hooks.ts)
export type { Scalars, JsonValue } from './scalars.js'
export { isJsonValue, parseSafe, GRAPHQL_SCALAR_TO_TS } from './scalars.js'

// Re-export GraphQL types
export { Currency, HistoryDuration } from './graphql.js'
export type {
  Amount,
  Token,
  TokenProject,
  TokenMarket,
  TokenBalance,
  V2Pair,
  V3Pool,
  V4Pool,
  Portfolio,
  NftCollection,
  NftAsset,
  NftBalance,
  AssetActivity,
  Transaction,
  TransactionDetails,
  SwapOrderDetails,
  TokenTransfer,
  ApplicationContract,
  Maybe,
} from './graphql.js'

// Re-export Chain Info types (matches frontend UniverseChainInfo)
export type {
  NativeCurrencyInfo,
  WrappedNativeCurrencyInfo,
  UniverseChainInfo,
  BackendChainConfig,
  ExplorerInfo,
  SpotPriceStablecoinAmount,
  StablecoinTokenInfo,
  RetryOptions,
} from './chainInfo.types.js'
export {
  RPCType,
  NetworkLayer,
  getNativeCurrencyInfo,
  getWrappedNativeCurrencyInfo,
  getBackendChainInfo,
  getBackendChainInfoFromChainId,
} from './chainInfo.types.js'

// Re-export Chain Info Service
export {
  getChainInfo,
  getChainInfoFromChainId,
  getChainNativeCurrency,
  getChainWrappedNativeCurrency,
  getAllSupportedChainsInfo,
  getChainInfoForApi,
} from '../services/chainInfoService.js'

// Re-export Trading API types
export { ChainId, SafetyLevel, Routing, OrderStatus, TradeType } from './tradingApi.js'
export type {
  // GetSwappableTokensChainsResponse, // Removed: does not exist in tradingApi.js
  GetSwappableTokensResponse,
  SwappableToken,
  // SwappableTokenChainGroup, // Removed: does not exist in tradingApi.js
  TokenProject as TradingApiTokenProject,
  ApprovalRequest,
  ApprovalResponse,
  QuoteRequest,
  QuoteResponse,
  CreateSwapRequest,
  CreateSwapResponse,
  GetOrdersResponse,
  OrderRequest,
  OrderResponse,
} from './tradingApi.js'

// Re-export Data Source types
export type { Chain as DataSourceChain, Currency as DataSourceCurrency } from './dataSource.types.js'
export type {
  LocalTokenDataSource,
  LocalPoolDataSource,
  LocalPortfolioDataSource,
  TokenListDataSource,
  TokenListToken,
  NFTCollectionDataSourceStructure,
  NFTAssetDataSourceStructure,
  Amount as DataSourceAmount,
  TokenMarket as DataSourceTokenMarket,
  TokenProject as DataSourceTokenProject,
  FeeData,
  ProtectionInfo,
} from './dataSource.types.js'

// Re-export GraphQL Resolver types (if needed)
export type {
  ResolversParentTypes,
  ResolversTypes,
  Resolvers,
} from './graphql.resolvers.js'

// Re-export GraphQL Input types (if needed)
export type {
  ContractInput,
  CurrencyAmountInput,
  AmountInput,
  TokenInput,
  PoolInput,
} from './graphql.inputs.js'

// Re-export ConnectRPC types (if needed)
export type {
  ExploreStatsRequest,
  ExploreStatsResponse,
  TokenRankingsRequest,
  TokenRankingsResponse,
} from './connectrpc.js'

// Re-export Auth types（与前端 AuthData 对齐，用于签名请求解析与校验）
export type { AuthData } from './auth.js'
export { getAuthDataFromRequest, validateAuthDataTimestamp } from './auth.js'

