/**
 * Combined resolvers for GraphQL API
 *
 * This file exports all resolvers used by the GraphQL server.
 * Query resolvers include:
 * - Standard pool queries (v3Pool, topV3Pools, etc.)
 * - Pool queries for token pairs (v3PoolsForTokenPair, v4PoolsForTokenPair)
 *   These use GET_POOLS_FOR_TOKEN_PAIR_QUERY from poolQueries.ts
 */

import { QueryResolvers } from './QueryResolver.js'
import { V3PoolResolvers } from './V3PoolResolver.js'
import { V2PairResolvers } from './V2PairResolver.js'
import { V4PoolResolvers } from './V4PoolResolver.js'
import { TokenResolvers } from './Token_implements_IContract_Resolver.js'
import { NftCollectionResolvers } from './NftCollectionResolver.js'
import { NftCollectionEdgeResolvers } from './NftCollectionEdgeResolver.js'
import { NftCollectionConnectionResolvers } from './NftCollectionConnectionResolver.js'
import { NftContractResolvers } from './NftContractResolver.js'
import { PageInfoResolvers } from './PageInfoResolver.js'
import { NftCollectionMarketResolvers } from './NftCollectionMarketResolver.js'
import { NftOrderResolvers } from './NftOrderResolver.js'
import { NftOrderConnectionResolvers } from './NftOrderConnectionResolver.js'
import { NftOrderEdgeResolvers } from './NftOrderEdgeResolver.js'
import { QuoteResolvers } from './QuoteResolver.js'
import { ImageResolvers } from './ImageResolver.js'
import { DimensionsResolvers } from './DimensionsResolver.js'
import { IPoolResolvers } from './IPoolResolver.js'
import { PoolTransactionResolvers } from './PoolTransactionResolver.js'
import { TimestampedPoolPriceResolvers } from './TimestampedPoolPriceResolver.js'
import { AmountChangeResolvers } from './AmountChangeResolver.js'
import { TransactionResolvers } from './TransactionResolver.js'
import { TransactionNotificationResolvers } from './TransactionNotificationResolver.js'
import { TokenAmountResolvers } from './TokenAmountResolver.js'
import { ApplicationContractResolvers } from './ApplicationContractResolver.js'
import { DescriptionTranslationsResolvers } from './DescriptionTranslationsResolver.js'
import { PushNotificationResolvers } from './PushNotificationResolver.js'
import { PoolTickResolvers } from './PoolTickResolver.js'
import { NftActivityResolvers } from './NftActivityResolver.js'
import { NftAssetResolvers } from './NftAssetResolver.js'
import { NftAssetRarityResolvers } from './NftAssetRarityResolver.js'
import { NftAssetTraitResolvers } from './NftAssetTraitResolver.js'
import { NftBalanceResolvers } from './NftBalanceResolver.js'
import { NftCollectionBalanceResolvers } from './NftCollectionBalanceResolver.js'
import { NftCollectionMarketplaceResolvers } from './NftCollectionMarketplaceResolver.js'
import { NftCollectionTraitResolvers } from './NftCollectionTraitResolver.js'
import { NftCollectionTraitStatsResolvers } from './NftCollectionTraitStatsResolver.js'
import { NftFeeResolvers } from './NftFeeResolver.js'
import { NftProfileResolvers } from './NftProfileResolver.js'
import { NftRouteResponseResolvers } from './NftRouteResponseResolver.js'
import { NftTradeResolvers } from './NftTradeResolver.js'
import { OffRampServiceProviderResolvers } from './OffRampServiceProviderResolver.js'
import { OnRampServiceProviderResolvers } from './OnRampServiceProviderResolver.js'
import { AssetActivityResolvers } from './AssetActivityResolver.js'
import { AssetActivityConnectionResolvers } from './AssetActivityConnectionResolver.js'
import { AssetActivityEdgeResolvers } from './AssetActivityEdgeResolver.js'
import { TokenTransferResolvers } from './TokenTransferResolver.js'
import { NftTransferResolvers } from './NftTransferResolver.js'
import { OnRampTransferResolvers } from './OnRampTransferResolver.js'
import { TokenApprovalResolvers } from './TokenApprovalResolver.js'
import { NftApprovalResolvers } from './NftApprovalResolver.js'
import { NftApproveForAllResolvers } from './NftApproveForAllResolver.js'
import { OffRampTransferResolvers } from './OffRampTransferResolver.js'
import { ActivityDetailsResolvers } from './ActivityDetailsResolver.js'
import { TransactionDetailsResolvers } from './TransactionDetailsResolver.js'
import { SwapOrderDetailsResolvers } from './SwapOrderDetailsResolver.js'
import { OnRampTransactionDetailsResolvers } from './OnRampTransactionDetailsResolver.js'
import { OffRampTransactionDetailsResolvers } from './OffRampTransactionDetailsResolver.js'
import { PortfolioResolvers, TokenBalanceResolvers } from './PortfolioResolver.js'
import { AWSJSONResolver } from './AWSJSONResolver.js'
import { EthereumAddressScalar } from '../scalars/ethereumAddressScalar.js'
import { NetworkFeeResolvers } from './NetworkFeeResolver.js'
import { StatusResolvers } from './StatusResolver.js'
import { MutationResolvers } from './MutationResolver.js'
import { SubscriptionResolvers } from './SubscriptionResolver.js'
import { FeeDataResolvers } from './FeeDataResolver.js'
import { NftActivityEdgeResolvers } from './NftActivityEdgeResolver.js'
import { NftActivityConnectionResolvers } from './NftActivityConnectionResolver.js'
import { NftAssetEdgeResolvers } from './NftAssetEdgeResolver.js'
import { NftAssetConnectionResolvers } from './NftAssetConnectionResolver.js'
import { NftBalanceEdgeResolvers } from './NftBalanceEdgeResolver.js'
import { NftBalanceConnectionResolvers } from './NftBalanceConnectionResolver.js'
import { NftCollectionBalanceEdgeResolvers } from './NftCollectionBalanceEdgeResolver.js'
import { NftCollectionBalanceConnectionResolvers } from './NftCollectionBalanceConnectionResolver.js'

export const resolvers = {
  Query: QueryResolvers.Query, // Includes v3PoolsForTokenPair, v4PoolsForTokenPair, etc.
  Mutation: MutationResolvers.Mutation, // assetActivity, heartbeat, unsubscribe
  Subscription: SubscriptionResolvers.Subscription, // onAssetActivity
  AWSJSON: AWSJSONResolver,
  EthereumAddress: EthereumAddressScalar,
  V3Pool: V3PoolResolvers.V3Pool,
  V2Pair: V2PairResolvers.V2Pair,
  V4Pool: V4PoolResolvers.V4Pool,
  Token: TokenResolvers.Token,
  TokenProject: TokenResolvers.TokenProject,
  TokenMarket: TokenResolvers.TokenMarket,
  TokenProjectMarket: TokenBalanceResolvers.TokenProjectMarket,
  ProtectionInfo: TokenResolvers.ProtectionInfo,
  BlockaidFees: TokenResolvers.BlockaidFees,
  FeeData: FeeDataResolvers.FeeData,
  Amount: TokenResolvers.Amount,
  TimestampedAmount: TokenResolvers.TimestampedAmount,
  TimestampedOhlc: TokenResolvers.TimestampedOhlc,
  PriceHighLow: TokenResolvers.PriceHighLow,
  // NFT Collection resolvers
  NftCollection: NftCollectionResolvers.NftCollection,
  NftCollectionEdge: NftCollectionEdgeResolvers.NftCollectionEdge,
  NftCollectionConnection: NftCollectionConnectionResolvers.NftCollectionConnection,
  NftCollectionMarket: NftCollectionMarketResolvers.NftCollectionMarket,
  // NFT Contract resolver
  NftContract: NftContractResolvers.NftContract,
  // Page Info resolver
  PageInfo: PageInfoResolvers.PageInfo,
  // NFT Order resolvers
  NftOrder: NftOrderResolvers.NftOrder,
  NftOrderConnection: NftOrderConnectionResolvers.NftOrderConnection,
  NftOrderEdge: NftOrderEdgeResolvers.NftOrderEdge,
  QuotePoolInfo: QuoteResolvers.QuotePoolInfo,
  QuoteTokenInfo: QuoteResolvers.QuoteTokenInfo,
  QuoteV2PairInfo: QuoteResolvers.QuoteV2PairInfo,
  PoolsForPairResponse: QuoteResolvers.PoolsForPairResponse,
  V4PoolHook: V4PoolResolvers.V4PoolHook,
  RewardsCampaign: V4PoolResolvers.RewardsCampaign,
  V3PoolTick: PoolTickResolvers.V3PoolTick,
  V4PoolTick: PoolTickResolvers.V4PoolTick,
  // Image resolver
  Image: ImageResolvers.Image,
  // Dimensions resolver
  Dimensions: DimensionsResolvers.Dimensions,
  // IPool resolver
  IPool: IPoolResolvers.IPool,
  // Pool Transaction resolver
  PoolTransaction: PoolTransactionResolvers.PoolTransaction,
  // Timestamped Pool Price resolver
  TimestampedPoolPrice: TimestampedPoolPriceResolvers.TimestampedPoolPrice,
  // Amount Change resolver
  AmountChange: AmountChangeResolvers.AmountChange,
  // Asset Activity resolver
  AssetActivity: AssetActivityResolvers.AssetActivity,
  AssetActivityConnection: AssetActivityConnectionResolvers.AssetActivityConnection,
  AssetActivityEdge: AssetActivityEdgeResolvers.AssetActivityEdge,
  // Transaction resolvers
  Transaction: TransactionResolvers.Transaction,
  TransactionNotification: TransactionNotificationResolvers.TransactionNotification,
  // Token Amount resolver
  TokenAmount: TokenAmountResolvers.TokenAmount,
  // Application Contract resolver
  ApplicationContract: ApplicationContractResolvers.ApplicationContract,
  // Description Translations resolver
  DescriptionTranslations: DescriptionTranslationsResolvers.DescriptionTranslations,
  // Push Notification resolver
  PushNotification: PushNotificationResolvers.PushNotification,
  // NFT Types resolvers
  NftActivity: NftActivityResolvers.NftActivity,
  NftAsset: NftAssetResolvers.NftAsset,
  NftAssetRarity: NftAssetRarityResolvers.NftAssetRarity,
  NftAssetTrait: NftAssetTraitResolvers.NftAssetTrait,
  NftBalance: NftBalanceResolvers.NftBalance,
  NftCollectionBalance: NftCollectionBalanceResolvers.NftCollectionBalance,
  NftCollectionMarketplace: NftCollectionMarketplaceResolvers.NftCollectionMarketplace,
  NftCollectionTrait: NftCollectionTraitResolvers.NftCollectionTrait,
  NftCollectionTraitStats: NftCollectionTraitStatsResolvers.NftCollectionTraitStats,
  NftFee: NftFeeResolvers.NftFee,
  NftProfile: NftProfileResolvers.NftProfile,
  NftRouteResponse: NftRouteResponseResolvers.NftRouteResponse,
  NftTrade: NftTradeResolvers.NftTrade,
  // Ramp Service Provider resolvers
  OffRampServiceProvider: OffRampServiceProviderResolvers.OffRampServiceProvider,
  OnRampServiceProvider: OnRampServiceProviderResolvers.OnRampServiceProvider,
  // Asset Activity resolver
  AssetChange: AssetActivityResolvers.AssetChange,
  // Asset Change resolvers
  TokenTransfer: TokenTransferResolvers.TokenTransfer,
  NftTransfer: NftTransferResolvers.NftTransfer,
  OnRampTransfer: OnRampTransferResolvers.OnRampTransfer,
  TokenApproval: TokenApprovalResolvers.TokenApproval,
  NftApproval: NftApprovalResolvers.NftApproval,
  NftApproveForAll: NftApproveForAllResolvers.NftApproveForAll,
  OffRampTransfer: OffRampTransferResolvers.OffRampTransfer,
  // Activity Details resolver
  ActivityDetails: ActivityDetailsResolvers.ActivityDetails,
  // Activity Details resolvers
  TransactionDetails: TransactionDetailsResolvers.TransactionDetails,
  SwapOrderDetails: SwapOrderDetailsResolvers.SwapOrderDetails,
  OnRampTransactionDetails: OnRampTransactionDetailsResolvers.OnRampTransactionDetails,
  OffRampTransactionDetails: OffRampTransactionDetailsResolvers.OffRampTransactionDetails,
  // Portfolio resolvers
  Portfolio: PortfolioResolvers.Portfolio,
  TokenBalance: TokenBalanceResolvers.TokenBalance,
  // Network Fee resolver
  NetworkFee: NetworkFeeResolvers.NetworkFee,
  // Status resolver
  Status: StatusResolvers.Status,
  // NFT Connection/Edge resolvers
  NftActivityConnection: NftActivityConnectionResolvers.NftActivityConnection,
  NftActivityEdge: NftActivityEdgeResolvers.NftActivityEdge,
  NftAssetConnection: NftAssetConnectionResolvers.NftAssetConnection,
  NftAssetEdge: NftAssetEdgeResolvers.NftAssetEdge,
  NftBalanceConnection: NftBalanceConnectionResolvers.NftBalanceConnection,
  NftBalanceEdge: NftBalanceEdgeResolvers.NftBalanceEdge,
  NftCollectionBalanceConnection: NftCollectionBalanceConnectionResolvers.NftCollectionBalanceConnection,
  NftCollectionBalanceEdge: NftCollectionBalanceEdgeResolvers.NftCollectionBalanceEdge,
}

