/**
 * GraphQL Query/Mutation/Subscription Type Definitions
 *
 * ⚠️  AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
 *
 * This file re-exports types from the generated GraphQL types in:
 * packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts
 *
 * To regenerate, run:
 *   yarn sync:graphql-types
 *
 * Or after updating GraphQL schema:
 *   cd packages/uniswap && yarn graphql:generate
 *   cd ../../backend && yarn sync:graphql-types
 *
 * Note: Type-only imports are used for types (erased at compile time).
 * Most enums are defined here (copied from frontend); Chain is re-exported from frontend for consistency.
 */

// Type-only imports from generated GraphQL types
import type { IPoolCumulativeVolumeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { IPoolHistoricalVolumeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { IPoolPriceHistoryArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { IPoolTransactionsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { Mutation } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { MutationAssetActivityArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { MutationHeartbeatArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { MutationUnsubscribeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftAssetListingsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionAssetsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionMarketsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionMarketFloorPricePercentChangeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionMarketMarketplacesArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionMarketSalesArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionMarketVolumeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionMarketVolumePercentChangeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PortfolioAssetActivitiesArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PortfolioAssetActivitiesConnectionArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PortfolioNftBalancesArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PortfolioTokensTotalDenominatedValueChangeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { Query } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryConvertArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryDailyProtocolTvlArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryHistoricalProtocolVolumeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryIsV3SubgraphStaleArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryNftActivityArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryNftAssetsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryNftBalancesArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryNftCollectionBalancesArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryNftCollectionsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryNftRouteArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryPortfoliosArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QuerySearchTokensArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryTokenArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryTokenProjectsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryTokensArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryTopCollectionsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryTopTokensArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryTopV2PairsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryTopV3PoolsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryTopV4PoolsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryTransactionNotificationArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryV2PairArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryV2TransactionsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryV3PoolArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryV3PoolsForTokenPairArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryV3TransactionsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryV4PoolArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryV4PoolsForTokenPairArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QueryV4TransactionsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { Subscription } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SubscriptionOnAssetActivityArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenMarketArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenV2TransactionsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenV3TransactionsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenV4TransactionsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenMarketFullyDilutedValuationArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenMarketHistoricalTvlArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenMarketHistoricalVolumeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenMarketOhlcArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenMarketPriceHighLowArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenMarketPriceHistoryArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenMarketPricePercentChangeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenMarketTotalValueLockedArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenMarketVolumeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectMarketsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectMarketPriceHighLowArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectMarketPriceHistoryArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectMarketPricePercentChangeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2PairCumulativeVolumeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2PairHistoricalVolumeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2PairPriceHistoryArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2PairTransactionsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolCumulativeVolumeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolHistoricalVolumeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolPriceHistoryArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolTicksArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolTransactionsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolCumulativeVolumeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolHistoricalVolumeArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolPriceHistoryArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolTicksArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolTransactionsArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SubscriptionSubscribeFn } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SubscriptionResolveFn } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SubscriptionObject } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { DeferDirectiveArgs } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SubscriptionSubscriberObject } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';

// Re-export all types
export type { IPoolCumulativeVolumeArgs };
export type { IPoolHistoricalVolumeArgs };
export type { IPoolPriceHistoryArgs };
export type { IPoolTransactionsArgs };
export type { Mutation };
export type { MutationAssetActivityArgs };
export type { MutationHeartbeatArgs };
export type { MutationUnsubscribeArgs };
export type { NftAssetListingsArgs };
export type { NftCollectionAssetsArgs };
export type { NftCollectionMarketsArgs };
export type { NftCollectionMarketFloorPricePercentChangeArgs };
export type { NftCollectionMarketMarketplacesArgs };
export type { NftCollectionMarketSalesArgs };
export type { NftCollectionMarketVolumeArgs };
export type { NftCollectionMarketVolumePercentChangeArgs };
export type { PortfolioAssetActivitiesArgs };
export type { PortfolioAssetActivitiesConnectionArgs };
export type { PortfolioNftBalancesArgs };
export type { PortfolioTokensTotalDenominatedValueChangeArgs };
export type { Query };
export type { QueryConvertArgs };
export type { QueryDailyProtocolTvlArgs };
export type { QueryHistoricalProtocolVolumeArgs };
export type { QueryIsV3SubgraphStaleArgs };
export type { QueryNftActivityArgs };
export type { QueryNftAssetsArgs };
export type { QueryNftBalancesArgs };
export type { QueryNftCollectionBalancesArgs };
export type { QueryNftCollectionsArgs };
export type { QueryNftRouteArgs };
export type { QueryPortfoliosArgs };
export type { QuerySearchTokensArgs };
export type { QueryTokenArgs };
export type { QueryTokenProjectsArgs };
export type { QueryTokensArgs };
export type { QueryTopCollectionsArgs };
export type { QueryTopTokensArgs };
export type { QueryTopV2PairsArgs };
export type { QueryTopV3PoolsArgs };
export type { QueryTopV4PoolsArgs };
export type { QueryTransactionNotificationArgs };
export type { QueryV2PairArgs };
export type { QueryV2TransactionsArgs };
export type { QueryV3PoolArgs };
export type { QueryV3PoolsForTokenPairArgs };
export type { QueryV3TransactionsArgs };
export type { QueryV4PoolArgs };
export type { QueryV4PoolsForTokenPairArgs };
export type { QueryV4TransactionsArgs };
export type { Subscription };
export type { SubscriptionOnAssetActivityArgs };
export type { TokenMarketArgs };
export type { TokenV2TransactionsArgs };
export type { TokenV3TransactionsArgs };
export type { TokenV4TransactionsArgs };
export type { TokenMarketFullyDilutedValuationArgs };
export type { TokenMarketHistoricalTvlArgs };
export type { TokenMarketHistoricalVolumeArgs };
export type { TokenMarketOhlcArgs };
export type { TokenMarketPriceHighLowArgs };
export type { TokenMarketPriceHistoryArgs };
export type { TokenMarketPricePercentChangeArgs };
export type { TokenMarketTotalValueLockedArgs };
export type { TokenMarketVolumeArgs };
export type { TokenProjectMarketsArgs };
export type { TokenProjectMarketPriceHighLowArgs };
export type { TokenProjectMarketPriceHistoryArgs };
export type { TokenProjectMarketPricePercentChangeArgs };
export type { V2PairCumulativeVolumeArgs };
export type { V2PairHistoricalVolumeArgs };
export type { V2PairPriceHistoryArgs };
export type { V2PairTransactionsArgs };
export type { V3PoolCumulativeVolumeArgs };
export type { V3PoolHistoricalVolumeArgs };
export type { V3PoolPriceHistoryArgs };
export type { V3PoolTicksArgs };
export type { V3PoolTransactionsArgs };
export type { V4PoolCumulativeVolumeArgs };
export type { V4PoolHistoricalVolumeArgs };
export type { V4PoolPriceHistoryArgs };
export type { V4PoolTicksArgs };
export type { V4PoolTransactionsArgs };
export type { SubscriptionSubscribeFn };
export type { SubscriptionResolveFn };
export type { SubscriptionObject };
export type { DeferDirectiveArgs };
export type { SubscriptionSubscriberObject };

