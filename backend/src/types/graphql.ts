/**
 * GraphQL Core Type Definitions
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
import type { PortfolioValueModifier } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { Amount } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AmountChange } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { Image } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { Token } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProject } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenMarket } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenBalance } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FeeData } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { BlockaidFees } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ProtectionInfo } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PoolTransaction } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { IPool } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2Pair } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3Pool } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4Pool } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolTick } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolTick } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolHook } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { RewardsCampaign } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TimestampedAmount } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TimestampedOhlc } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TimestampedPoolPrice } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollection } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftContract } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftAsset } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftBalance } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionMarket } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionEdge } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionConnection } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PageInfo } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { Portfolio } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectMarket } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AssetActivity } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ActivityDetails } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AssetChange } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { Transaction } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionDetails } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SwapOrderDetails } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OnRampTransactionDetails } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OffRampTransactionDetails } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenTransfer } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftTransfer } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenApproval } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftApproval } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftApproveForAll } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OnRampTransfer } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OffRampTransfer } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ApplicationContract } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NetworkFee } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OnRampServiceProvider } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OffRampServiceProvider } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { Maybe } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { Scalars } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AssetActivityConnection } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AssetActivityEdge } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { DescriptionTranslations } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { Dimensions } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { IAmount } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { IContract } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftActivity } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftActivityConnection } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftActivityEdge } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftAssetConnection } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftAssetEdge } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftAssetOwner } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftAssetRarity } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftAssetTrait } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftBalanceConnection } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftBalanceEdge } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionBalance } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionBalanceConnection } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionBalanceEdge } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionMarketplace } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionTrait } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionTraitStats } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftFee } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftOrder } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftOrderConnection } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftOrderEdge } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftProfile } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftRouteResponse } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftTrade } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PushNotification } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { Status } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenAmount } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionNotification } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPriceHistoryQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPriceHistoryQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AccountListQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AccountListQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchPopularNftCollectionsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchPopularNftCollectionsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftItemScreenQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftItemScreenQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionScreenQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionScreenQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftsTabQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftsTabQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenBalanceMainPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenBalanceQuantityPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenBalancePartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PortfolioBalancesQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PortfolioBalancesQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { MultiplePortfolioBalancesQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { MultiplePortfolioBalancesQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SelectWalletScreenQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SelectWalletScreenQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionHistoryUpdaterQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionHistoryUpdaterQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenDetailsScreenQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenDetailsScreenQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectDescriptionQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectDescriptionQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionListQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionListQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FeedTransactionListQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FeedTransactionListQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopTokensQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopTokensQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchTokensQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchTokensQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ExploreSearchQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ExploreSearchQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenBasicInfoPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenBasicProjectPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectUrlsPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectMarketsPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenMarketPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenFeeDataPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProtectionInfoPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopTokenPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { HomeScreenTokenPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { HomeScreenTokensQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { HomeScreenTokensQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FavoriteTokenCardQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FavoriteTokenCardQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { WidgetTokensQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { WidgetTokensQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokensQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokensQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ConvertQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ConvertQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SubgraphDataSourcesQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SubgraphDataSourcesQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftBalanceLookupFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { HistoricalProtocolVolumeQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { HistoricalProtocolVolumeQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { DailyProtocolTvlQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { DailyProtocolTvlQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { RecentTokenTransfersQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { RecentTokenTransfersQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { RecentlySearchedAssetsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { RecentlySearchedAssetsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SimpleTokenDetailsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenSpotPriceQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenSpotPriceQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { UniswapPricesQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { UniswapPricesQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftAssetPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftTransferPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenAssetPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenTransferPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OnRampTransferPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenApprovalPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftApprovalPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftApproveForAllPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionDetailsPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OnRampTransactionDetailsPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OffRampTransferPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OffRampTransactionDetailsPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SwapOrderDetailsPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AssetActivityPartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ActivityWebQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ActivityWebQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OnAssetActivitySubscriptionVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OnAssetActivitySubscription } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AllV3TicksQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AllV3TicksQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AllV4TicksQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AllV4TicksQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FeeTierDistributionQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FeeTierDistributionQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPromoQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPromoQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CollectionPromoQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CollectionPromoQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { DailyProtocolVolumeQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { DailyProtocolVolumeQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { IsV3SubgraphStaleQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { IsV3SubgraphStaleQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CollectionSearchQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CollectionSearchQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftDetailsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftDetailsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftActivityQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftActivityQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftBalanceQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftBalanceQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftRouteQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftRouteQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftUniversalRouterAddressQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftUniversalRouterAddressQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TrendingCollectionsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TrendingCollectionsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AssetQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AssetQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CollectionQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CollectionQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPriceFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PoolPriceHistoryQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PoolPriceHistoryQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PoolVolumeHistoryQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PoolVolumeHistoryQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2PairQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2PairQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PoolTransactionTokenFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolTransactionsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolTransactionsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolTransactionsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolTransactionsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2PairTransactionsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2PairTransactionsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QuickTokenBalancePartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PortfolioTokenBalancePartsFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QuickTokenBalancesWebQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QuickTokenBalancesWebQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchPopularTokensWebQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchPopularTokensWebQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchTokensWebQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchTokensWebQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenWebQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenWebQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectWebQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectWebQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CandlestickOhlcFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PriceHistoryFallbackFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPriceQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPriceQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenHistoricalVolumesQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenHistoricalVolumesQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenHistoricalTvlsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenHistoricalTvlsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4TokenTransactionsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4TokenTransactionsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3TokenTransactionsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3TokenTransactionsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2TokenTransactionsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2TokenTransactionsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopV4PoolsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopV4PoolsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopV3PoolsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopV3PoolsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopV2PairsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopV2PairsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionNotificationQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionNotificationQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionTokenFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PoolTxFragment } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4TransactionsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4TransactionsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3TransactionsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3TransactionsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2TransactionsQueryVariables } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2TransactionsQuery } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPriceHistoryQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPriceHistoryLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPriceHistoryQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AccountListQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AccountListLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AccountListQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchPopularNftCollectionsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchPopularNftCollectionsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchPopularNftCollectionsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftItemScreenQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftItemScreenLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftItemScreenQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionScreenQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionScreenLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionScreenQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftsTabQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftsTabLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftsTabQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PortfolioBalancesQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PortfolioBalancesLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PortfolioBalancesQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { MultiplePortfolioBalancesQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { MultiplePortfolioBalancesLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { MultiplePortfolioBalancesQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SelectWalletScreenQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SelectWalletScreenLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SelectWalletScreenQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionHistoryUpdaterQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionHistoryUpdaterLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionHistoryUpdaterQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenDetailsScreenQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenDetailsScreenLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenDetailsScreenQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectDescriptionQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectDescriptionLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectDescriptionQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionListQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionListLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionListQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FeedTransactionListQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FeedTransactionListLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FeedTransactionListQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopTokensQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopTokensLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopTokensQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchTokensQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchTokensLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchTokensQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ExploreSearchQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ExploreSearchLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ExploreSearchQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { HomeScreenTokensQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { HomeScreenTokensLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { HomeScreenTokensQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FavoriteTokenCardQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FavoriteTokenCardLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FavoriteTokenCardQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { WidgetTokensQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { WidgetTokensLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { WidgetTokensQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokensQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokensLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokensQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ConvertQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ConvertLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ConvertQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SubgraphDataSourcesQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SubgraphDataSourcesLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SubgraphDataSourcesQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { HistoricalProtocolVolumeQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { HistoricalProtocolVolumeLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { HistoricalProtocolVolumeQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { DailyProtocolTvlQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { DailyProtocolTvlLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { DailyProtocolTvlQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { RecentTokenTransfersQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { RecentTokenTransfersLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { RecentTokenTransfersQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { RecentlySearchedAssetsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { RecentlySearchedAssetsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { RecentlySearchedAssetsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenSpotPriceQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenSpotPriceLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenSpotPriceQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { UniswapPricesQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { UniswapPricesLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { UniswapPricesQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ActivityWebQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ActivityWebLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ActivityWebQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OnAssetActivitySubscriptionHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OnAssetActivitySubscriptionResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AllV3TicksQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AllV3TicksLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AllV3TicksQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AllV4TicksQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AllV4TicksLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AllV4TicksQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FeeTierDistributionQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FeeTierDistributionLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { FeeTierDistributionQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPromoQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPromoLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPromoQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CollectionPromoQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CollectionPromoLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CollectionPromoQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { DailyProtocolVolumeQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { DailyProtocolVolumeLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { DailyProtocolVolumeQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { IsV3SubgraphStaleQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { IsV3SubgraphStaleLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { IsV3SubgraphStaleQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CollectionSearchQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CollectionSearchLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CollectionSearchQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftDetailsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftDetailsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftDetailsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftActivityQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftActivityLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftActivityQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftBalanceQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftBalanceLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftBalanceQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftRouteQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftRouteLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftRouteQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftUniversalRouterAddressQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftUniversalRouterAddressLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftUniversalRouterAddressQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TrendingCollectionsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TrendingCollectionsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TrendingCollectionsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AssetQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AssetLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AssetQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CollectionQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CollectionLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CollectionQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PoolPriceHistoryQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PoolPriceHistoryLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PoolPriceHistoryQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PoolVolumeHistoryQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PoolVolumeHistoryLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PoolVolumeHistoryQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2PairQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2PairLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2PairQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolTransactionsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolTransactionsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4PoolTransactionsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolTransactionsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolTransactionsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3PoolTransactionsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2PairTransactionsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2PairTransactionsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2PairTransactionsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QuickTokenBalancesWebQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QuickTokenBalancesWebLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { QuickTokenBalancesWebQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchPopularTokensWebQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchPopularTokensWebLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchPopularTokensWebQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchTokensWebQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchTokensWebLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SearchTokensWebQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenWebQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenWebLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenWebQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectWebQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectWebLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenProjectWebQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPriceQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPriceLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenPriceQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenHistoricalVolumesQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenHistoricalVolumesLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenHistoricalVolumesQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenHistoricalTvlsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenHistoricalTvlsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenHistoricalTvlsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4TokenTransactionsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4TokenTransactionsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4TokenTransactionsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3TokenTransactionsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3TokenTransactionsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3TokenTransactionsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2TokenTransactionsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2TokenTransactionsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2TokenTransactionsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopV4PoolsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopV4PoolsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopV4PoolsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopV3PoolsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopV3PoolsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopV3PoolsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopV2PairsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopV2PairsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TopV2PairsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionNotificationQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionNotificationLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionNotificationQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4TransactionsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4TransactionsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V4TransactionsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3TransactionsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3TransactionsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V3TransactionsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2TransactionsQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2TransactionsLazyQueryHookResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { V2TransactionsQueryResult } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TypeResolveFn } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { EthereumAddressScalarConfig } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';


// Enum definitions (extracted from frontend, but defined independently in backend)
// Server 内本地定义，避免运行时加载前端 types-and-hooks（含 @apollo/client）
enum Chain {
  Arbitrum = 'ARBITRUM',
  ArbitrumSepolia = 'ARBITRUM_SEPOLIA',
  AstrochainSepolia = 'ASTROCHAIN_SEPOLIA',
  Avalanche = 'AVALANCHE',
  Base = 'BASE',
  BaseSepolia = 'BASE_SEPOLIA',
  Blast = 'BLAST',
  Bnb = 'BNB',
  Celo = 'CELO',
  Ethereum = 'ETHEREUM',
  EthereumGoerli = 'ETHEREUM_GOERLI',
  EthereumSepolia = 'ETHEREUM_SEPOLIA',
  MonadTestnet = 'MONAD_TESTNET',
  Optimism = 'OPTIMISM',
  Polygon = 'POLYGON',
  Solana = 'SOLANA',
  Soneium = 'SONEIUM',
  Unichain = 'UNICHAIN',
  UnknownChain = 'UNKNOWN_CHAIN',
  Worldchain = 'WORLDCHAIN',
  XLayer = 'X_LAYER',
  Zksync = 'ZKSYNC',
  Zora = 'ZORA'
}

enum Currency {
  Ars = 'ARS',
  Aud = 'AUD',
  Brl = 'BRL',
  Cad = 'CAD',
  Cny = 'CNY',
  Cop = 'COP',
  Eth = 'ETH',
  Eur = 'EUR',
  Gbp = 'GBP',
  Hkd = 'HKD',
  Idr = 'IDR',
  Inr = 'INR',
  Jpy = 'JPY',
  Krw = 'KRW',
  Matic = 'MATIC',
  Mxn = 'MXN',
  Ngn = 'NGN',
  Nzd = 'NZD',
  Pkr = 'PKR',
  Rub = 'RUB',
  Sgd = 'SGD',
  Thb = 'THB',
  Try = 'TRY',
  Uah = 'UAH',
  Usd = 'USD',
  Vnd = 'VND'
}

enum HistoryDuration {
  Day = 'DAY',
  FiveMinute = 'FIVE_MINUTE',
  Hour = 'HOUR',
  Max = 'MAX',
  Month = 'MONTH',
  Week = 'WEEK',
  Year = 'YEAR'
}

enum ProtocolVersion {
  V2 = 'V2',
  V3 = 'V3',
  V4 = 'V4'
}

enum PoolTransactionType {
  Add = 'ADD',
  Remove = 'REMOVE',
  Swap = 'SWAP'
}

enum ProtectionResult {
  Benign = 'BENIGN',
  Malicious = 'MALICIOUS',
  Spam = 'SPAM',
  Unknown = 'UNKNOWN',
  Warning = 'WARNING'
}

enum ProtectionAttackType {
  AirdropPattern = 'AIRDROP_PATTERN',
  DynamicAnalysis = 'DYNAMIC_ANALYSIS',
  HighFees = 'HIGH_FEES',
  Honeypot = 'HONEYPOT',
  Impersonator = 'IMPERSONATOR',
  InorganicVolume = 'INORGANIC_VOLUME',
  KnownMalicious = 'KNOWN_MALICIOUS',
  Metadata = 'METADATA',
  Rugpull = 'RUGPULL',
  StaticCodeSignature = 'STATIC_CODE_SIGNATURE',
  Unknown = 'UNKNOWN',
  UnstableTokenPrice = 'UNSTABLE_TOKEN_PRICE'
}

enum TokenStandard {
  Erc20 = 'ERC20',
  Native = 'NATIVE'
}

enum SafetyLevel {
  Blocked = 'BLOCKED',
  MediumWarning = 'MEDIUM_WARNING',
  StrongWarning = 'STRONG_WARNING',
  Verified = 'VERIFIED'
}

enum ActivityType {
  Approve = 'APPROVE',
  Borrow = 'BORROW',
  Burn = 'BURN',
  Cancel = 'CANCEL',
  Claim = 'CLAIM',
  Deployment = 'DEPLOYMENT',
  Lend = 'LEND',
  Mint = 'MINT',
  Nft = 'NFT',
  OffRamp = 'OFF_RAMP',
  OnRamp = 'ON_RAMP',
  Receive = 'RECEIVE',
  Repay = 'REPAY',
  Send = 'SEND',
  Stake = 'STAKE',
  Swap = 'SWAP',
  SwapOrder = 'SWAP_ORDER',
  Staking = 'Staking',
  Unknown = 'UNKNOWN',
  Unstake = 'UNSTAKE',
  Withdraw = 'WITHDRAW',
  Market = 'market',
  Money = 'money'
}

enum AssetActivitySwitch {
  Alternate = 'ALTERNATE',
  Legacy = 'LEGACY'
}

enum TransactionStatus {
  Confirmed = 'CONFIRMED',
  Failed = 'FAILED',
  Pending = 'PENDING'
}

enum TransactionType {
  Approve = 'APPROVE',
  Borrow = 'BORROW',
  Bridging = 'BRIDGING',
  Cancel = 'CANCEL',
  Claim = 'CLAIM',
  Deployment = 'DEPLOYMENT',
  Execute = 'EXECUTE',
  Lend = 'LEND',
  Mint = 'MINT',
  OffRamp = 'OFF_RAMP',
  OnRamp = 'ON_RAMP',
  Receive = 'RECEIVE',
  Repay = 'REPAY',
  Send = 'SEND',
  Stake = 'STAKE',
  Swap = 'SWAP',
  SwapOrder = 'SWAP_ORDER',
  Unknown = 'UNKNOWN',
  Unstake = 'UNSTAKE',
  Withdraw = 'WITHDRAW'
}

enum TransactionDirection {
  In = 'IN',
  Out = 'OUT',
  Self = 'SELF'
}

enum SwapOrderStatus {
  Cancelled = 'CANCELLED',
  Error = 'ERROR',
  Expired = 'EXPIRED',
  Filled = 'FILLED',
  InsufficientFunds = 'INSUFFICIENT_FUNDS',
  Open = 'OPEN'
}

enum SwapOrderType {
  Dutch = 'DUTCH',
  DutchV2 = 'DUTCH_V2',
  DutchV3 = 'DUTCH_V3',
  Limit = 'LIMIT',
  Priority = 'PRIORITY'
}

enum NftStandard {
  Erc721 = 'ERC721',
  Erc1155 = 'ERC1155',
  Noncompliant = 'NONCOMPLIANT'
}

enum PriceSource {
  SubgraphV2 = 'SUBGRAPH_V2',
  SubgraphV3 = 'SUBGRAPH_V3',
  SubgraphV4 = 'SUBGRAPH_V4',
  UniswapX = 'UNISWAP_X'
}

enum HighLow {
  High = 'HIGH',
  Low = 'LOW'
}

enum TokenSortableField {
  MarketCap = 'MARKET_CAP',
  Popularity = 'POPULARITY',
  TotalValueLocked = 'TOTAL_VALUE_LOCKED',
  Volume = 'VOLUME'
}

enum CollectionSortableField {
  Volume = 'VOLUME'
}

enum MediaType {
  Audio = 'AUDIO',
  Image = 'IMAGE',
  Raw = 'RAW',
  Video = 'VIDEO'
}

enum NftActivityType {
  CancelListing = 'CANCEL_LISTING',
  Listing = 'LISTING',
  Sale = 'SALE',
  Transfer = 'TRANSFER'
}

enum NftAssetSortableField {
  Price = 'PRICE',
  Rarity = 'RARITY'
}

enum NftMarketplace {
  Cryptopunks = 'CRYPTOPUNKS',
  Foundation = 'FOUNDATION',
  Looksrare = 'LOOKSRARE',
  Nft20 = 'NFT20',
  Nftx = 'NFTX',
  Opensea = 'OPENSEA',
  Sudoswap = 'SUDOSWAP',
  X2Y2 = 'X2Y2'
}

enum NftRarityProvider {
  RaritySniper = 'RARITY_SNIPER'
}

enum OrderStatus {
  Cancelled = 'CANCELLED',
  Executed = 'EXECUTED',
  Expired = 'EXPIRED',
  Valid = 'VALID'
}

enum OrderType {
  Listing = 'LISTING',
  Offer = 'OFFER'
}

enum PoolTransactionSortableField {
  /** Sort by timestamp (default, descending = most recent first) */
  Timestamp = 'TIMESTAMP',
  /** Sort by token0 quantity */
  Token0Quantity = 'TOKEN0_QUANTITY',
  /** Sort by token1 quantity */
  Token1Quantity = 'TOKEN1_QUANTITY',
  /** Sort by USD value */
  UsdValue = 'USD_VALUE'
}

enum SubscriptionType {
  AssetActivity = 'ASSET_ACTIVITY'
}

enum TokenTradeType {
  ExactInput = 'EXACT_INPUT',
  ExactOutput = 'EXACT_OUTPUT'
}

// Re-export all types
export type { PortfolioValueModifier };
export type { Amount };
export type { AmountChange };
export type { Image };
export type { Token };
export type { TokenProject };
export type { TokenMarket };
export type { TokenBalance };
export type { FeeData };
export type { BlockaidFees };
export type { ProtectionInfo };
export type { PoolTransaction };
export type { IPool };
export type { V2Pair };
export type { V3Pool };
export type { V4Pool };
export type { V3PoolTick };
export type { V4PoolTick };
export type { V4PoolHook };
export type { RewardsCampaign };
export type { TimestampedAmount };
export type { TimestampedOhlc };
export type { TimestampedPoolPrice };
export type { NftCollection };
export type { NftContract };
export type { NftAsset };
export type { NftBalance };
export type { NftCollectionMarket };
export type { NftCollectionEdge };
export type { NftCollectionConnection };
export type { PageInfo };
export type { Portfolio };
export type { TokenProjectMarket };
export type { AssetActivity };
export type { ActivityDetails };
export type { AssetChange };
export type { Transaction };
export type { TransactionDetails };
export type { SwapOrderDetails };
export type { OnRampTransactionDetails };
export type { OffRampTransactionDetails };
export type { TokenTransfer };
export type { NftTransfer };
export type { TokenApproval };
export type { NftApproval };
export type { NftApproveForAll };
export type { OnRampTransfer };
export type { OffRampTransfer };
export type { ApplicationContract };
export type { NetworkFee };
export type { OnRampServiceProvider };
export type { OffRampServiceProvider };
export type { Maybe };
export type { Scalars };
export type { AssetActivityConnection };
export type { AssetActivityEdge };
export type { DescriptionTranslations };
export type { Dimensions };
export type { IAmount };
export type { IContract };
export type { NftActivity };
export type { NftActivityConnection };
export type { NftActivityEdge };
export type { NftAssetConnection };
export type { NftAssetEdge };
export type { NftAssetOwner };
export type { NftAssetRarity };
export type { NftAssetTrait };
export type { NftBalanceConnection };
export type { NftBalanceEdge };
export type { NftCollectionBalance };
export type { NftCollectionBalanceConnection };
export type { NftCollectionBalanceEdge };
export type { NftCollectionMarketplace };
export type { NftCollectionTrait };
export type { NftCollectionTraitStats };
export type { NftFee };
export type { NftOrder };
export type { NftOrderConnection };
export type { NftOrderEdge };
export type { NftProfile };
export type { NftRouteResponse };
export type { NftTrade };
export type { PushNotification };
export type { Status };
export type { TokenAmount };
export type { TransactionNotification };
export type { TokenPriceHistoryQueryVariables };
export type { TokenPriceHistoryQuery };
export type { AccountListQueryVariables };
export type { AccountListQuery };
export type { SearchPopularNftCollectionsQueryVariables };
export type { SearchPopularNftCollectionsQuery };
export type { NftsQueryVariables };
export type { NftsQuery };
export type { NftItemScreenQueryVariables };
export type { NftItemScreenQuery };
export type { NftCollectionScreenQueryVariables };
export type { NftCollectionScreenQuery };
export type { NftsTabQueryVariables };
export type { NftsTabQuery };
export type { TokenBalanceMainPartsFragment };
export type { TokenBalanceQuantityPartsFragment };
export type { TokenBalancePartsFragment };
export type { PortfolioBalancesQueryVariables };
export type { PortfolioBalancesQuery };
export type { MultiplePortfolioBalancesQueryVariables };
export type { MultiplePortfolioBalancesQuery };
export type { SelectWalletScreenQueryVariables };
export type { SelectWalletScreenQuery };
export type { TransactionHistoryUpdaterQueryVariables };
export type { TransactionHistoryUpdaterQuery };
export type { TokenQueryVariables };
export type { TokenQuery };
export type { TokenDetailsScreenQueryVariables };
export type { TokenDetailsScreenQuery };
export type { TokenProjectDescriptionQueryVariables };
export type { TokenProjectDescriptionQuery };
export type { TokenProjectsQueryVariables };
export type { TokenProjectsQuery };
export type { TransactionListQueryVariables };
export type { TransactionListQuery };
export type { FeedTransactionListQueryVariables };
export type { FeedTransactionListQuery };
export type { TopTokensQueryVariables };
export type { TopTokensQuery };
export type { SearchTokensQueryVariables };
export type { SearchTokensQuery };
export type { ExploreSearchQueryVariables };
export type { ExploreSearchQuery };
export type { TokenPartsFragment };
export type { TokenBasicInfoPartsFragment };
export type { TokenBasicProjectPartsFragment };
export type { TokenProjectUrlsPartsFragment };
export type { TokenProjectMarketsPartsFragment };
export type { TokenMarketPartsFragment };
export type { TokenFeeDataPartsFragment };
export type { TokenProtectionInfoPartsFragment };
export type { TopTokenPartsFragment };
export type { HomeScreenTokenPartsFragment };
export type { HomeScreenTokensQueryVariables };
export type { HomeScreenTokensQuery };
export type { FavoriteTokenCardQueryVariables };
export type { FavoriteTokenCardQuery };
export type { WidgetTokensQueryVariables };
export type { WidgetTokensQuery };
export type { TokensQueryVariables };
export type { TokensQuery };
export type { ConvertQueryVariables };
export type { ConvertQuery };
export type { SubgraphDataSourcesQueryVariables };
export type { SubgraphDataSourcesQuery };
export type { NftBalanceLookupFragment };
export type { HistoricalProtocolVolumeQueryVariables };
export type { HistoricalProtocolVolumeQuery };
export type { DailyProtocolTvlQueryVariables };
export type { DailyProtocolTvlQuery };
export type { RecentTokenTransfersQueryVariables };
export type { RecentTokenTransfersQuery };
export type { RecentlySearchedAssetsQueryVariables };
export type { RecentlySearchedAssetsQuery };
export type { SimpleTokenDetailsFragment };
export type { TokenSpotPriceQueryVariables };
export type { TokenSpotPriceQuery };
export type { UniswapPricesQueryVariables };
export type { UniswapPricesQuery };
export type { NftAssetPartsFragment };
export type { NftTransferPartsFragment };
export type { TokenAssetPartsFragment };
export type { TokenTransferPartsFragment };
export type { OnRampTransferPartsFragment };
export type { TokenApprovalPartsFragment };
export type { NftApprovalPartsFragment };
export type { NftApproveForAllPartsFragment };
export type { TransactionPartsFragment };
export type { TransactionDetailsPartsFragment };
export type { OnRampTransactionDetailsPartsFragment };
export type { OffRampTransferPartsFragment };
export type { OffRampTransactionDetailsPartsFragment };
export type { SwapOrderDetailsPartsFragment };
export type { AssetActivityPartsFragment };
export type { ActivityWebQueryVariables };
export type { ActivityWebQuery };
export type { OnAssetActivitySubscriptionVariables };
export type { OnAssetActivitySubscription };
export type { AllV3TicksQueryVariables };
export type { AllV3TicksQuery };
export type { AllV4TicksQueryVariables };
export type { AllV4TicksQuery };
export type { FeeTierDistributionQueryVariables };
export type { FeeTierDistributionQuery };
export type { TokenPromoQueryVariables };
export type { TokenPromoQuery };
export type { CollectionPromoQueryVariables };
export type { CollectionPromoQuery };
export type { DailyProtocolVolumeQueryVariables };
export type { DailyProtocolVolumeQuery };
export type { IsV3SubgraphStaleQueryVariables };
export type { IsV3SubgraphStaleQuery };
export type { CollectionSearchQueryVariables };
export type { CollectionSearchQuery };
export type { NftDetailsQueryVariables };
export type { NftDetailsQuery };
export type { NftActivityQueryVariables };
export type { NftActivityQuery };
export type { NftBalanceQueryVariables };
export type { NftBalanceQuery };
export type { NftRouteQueryVariables };
export type { NftRouteQuery };
export type { NftUniversalRouterAddressQueryVariables };
export type { NftUniversalRouterAddressQuery };
export type { TrendingCollectionsQueryVariables };
export type { TrendingCollectionsQuery };
export type { AssetQueryVariables };
export type { AssetQuery };
export type { CollectionQueryVariables };
export type { CollectionQuery };
export type { TokenPriceFragment };
export type { V3PoolQueryVariables };
export type { V3PoolQuery };
export type { V4PoolQueryVariables };
export type { V4PoolQuery };
export type { PoolPriceHistoryQueryVariables };
export type { PoolPriceHistoryQuery };
export type { PoolVolumeHistoryQueryVariables };
export type { PoolVolumeHistoryQuery };
export type { V2PairQueryVariables };
export type { V2PairQuery };
export type { PoolTransactionTokenFragment };
export type { V4PoolTransactionsQueryVariables };
export type { V4PoolTransactionsQuery };
export type { V3PoolTransactionsQueryVariables };
export type { V3PoolTransactionsQuery };
export type { V2PairTransactionsQueryVariables };
export type { V2PairTransactionsQuery };
export type { QuickTokenBalancePartsFragment };
export type { PortfolioTokenBalancePartsFragment };
export type { QuickTokenBalancesWebQueryVariables };
export type { QuickTokenBalancesWebQuery };
export type { SearchPopularTokensWebQueryVariables };
export type { SearchPopularTokensWebQuery };
export type { SearchTokensWebQueryVariables };
export type { SearchTokensWebQuery };
export type { TokenWebQueryVariables };
export type { TokenWebQuery };
export type { TokenProjectWebQueryVariables };
export type { TokenProjectWebQuery };
export type { CandlestickOhlcFragment };
export type { PriceHistoryFallbackFragment };
export type { TokenPriceQueryVariables };
export type { TokenPriceQuery };
export type { TokenHistoricalVolumesQueryVariables };
export type { TokenHistoricalVolumesQuery };
export type { TokenHistoricalTvlsQueryVariables };
export type { TokenHistoricalTvlsQuery };
export type { V4TokenTransactionsQueryVariables };
export type { V4TokenTransactionsQuery };
export type { V3TokenTransactionsQueryVariables };
export type { V3TokenTransactionsQuery };
export type { V2TokenTransactionsQueryVariables };
export type { V2TokenTransactionsQuery };
export type { TopV4PoolsQueryVariables };
export type { TopV4PoolsQuery };
export type { TopV3PoolsQueryVariables };
export type { TopV3PoolsQuery };
export type { TopV2PairsQueryVariables };
export type { TopV2PairsQuery };
export type { TransactionNotificationQueryVariables };
export type { TransactionNotificationQuery };
export type { TransactionTokenFragment };
export type { PoolTxFragment };
export type { V4TransactionsQueryVariables };
export type { V4TransactionsQuery };
export type { V3TransactionsQueryVariables };
export type { V3TransactionsQuery };
export type { V2TransactionsQueryVariables };
export type { V2TransactionsQuery };
export type { TokenPriceHistoryQueryHookResult };
export type { TokenPriceHistoryLazyQueryHookResult };
export type { TokenPriceHistoryQueryResult };
export type { AccountListQueryHookResult };
export type { AccountListLazyQueryHookResult };
export type { AccountListQueryResult };
export type { SearchPopularNftCollectionsQueryHookResult };
export type { SearchPopularNftCollectionsLazyQueryHookResult };
export type { SearchPopularNftCollectionsQueryResult };
export type { NftsQueryHookResult };
export type { NftsLazyQueryHookResult };
export type { NftsQueryResult };
export type { NftItemScreenQueryHookResult };
export type { NftItemScreenLazyQueryHookResult };
export type { NftItemScreenQueryResult };
export type { NftCollectionScreenQueryHookResult };
export type { NftCollectionScreenLazyQueryHookResult };
export type { NftCollectionScreenQueryResult };
export type { NftsTabQueryHookResult };
export type { NftsTabLazyQueryHookResult };
export type { NftsTabQueryResult };
export type { PortfolioBalancesQueryHookResult };
export type { PortfolioBalancesLazyQueryHookResult };
export type { PortfolioBalancesQueryResult };
export type { MultiplePortfolioBalancesQueryHookResult };
export type { MultiplePortfolioBalancesLazyQueryHookResult };
export type { MultiplePortfolioBalancesQueryResult };
export type { SelectWalletScreenQueryHookResult };
export type { SelectWalletScreenLazyQueryHookResult };
export type { SelectWalletScreenQueryResult };
export type { TransactionHistoryUpdaterQueryHookResult };
export type { TransactionHistoryUpdaterLazyQueryHookResult };
export type { TransactionHistoryUpdaterQueryResult };
export type { TokenQueryHookResult };
export type { TokenLazyQueryHookResult };
export type { TokenQueryResult };
export type { TokenDetailsScreenQueryHookResult };
export type { TokenDetailsScreenLazyQueryHookResult };
export type { TokenDetailsScreenQueryResult };
export type { TokenProjectDescriptionQueryHookResult };
export type { TokenProjectDescriptionLazyQueryHookResult };
export type { TokenProjectDescriptionQueryResult };
export type { TokenProjectsQueryHookResult };
export type { TokenProjectsLazyQueryHookResult };
export type { TokenProjectsQueryResult };
export type { TransactionListQueryHookResult };
export type { TransactionListLazyQueryHookResult };
export type { TransactionListQueryResult };
export type { FeedTransactionListQueryHookResult };
export type { FeedTransactionListLazyQueryHookResult };
export type { FeedTransactionListQueryResult };
export type { TopTokensQueryHookResult };
export type { TopTokensLazyQueryHookResult };
export type { TopTokensQueryResult };
export type { SearchTokensQueryHookResult };
export type { SearchTokensLazyQueryHookResult };
export type { SearchTokensQueryResult };
export type { ExploreSearchQueryHookResult };
export type { ExploreSearchLazyQueryHookResult };
export type { ExploreSearchQueryResult };
export type { HomeScreenTokensQueryHookResult };
export type { HomeScreenTokensLazyQueryHookResult };
export type { HomeScreenTokensQueryResult };
export type { FavoriteTokenCardQueryHookResult };
export type { FavoriteTokenCardLazyQueryHookResult };
export type { FavoriteTokenCardQueryResult };
export type { WidgetTokensQueryHookResult };
export type { WidgetTokensLazyQueryHookResult };
export type { WidgetTokensQueryResult };
export type { TokensQueryHookResult };
export type { TokensLazyQueryHookResult };
export type { TokensQueryResult };
export type { ConvertQueryHookResult };
export type { ConvertLazyQueryHookResult };
export type { ConvertQueryResult };
export type { SubgraphDataSourcesQueryHookResult };
export type { SubgraphDataSourcesLazyQueryHookResult };
export type { SubgraphDataSourcesQueryResult };
export type { HistoricalProtocolVolumeQueryHookResult };
export type { HistoricalProtocolVolumeLazyQueryHookResult };
export type { HistoricalProtocolVolumeQueryResult };
export type { DailyProtocolTvlQueryHookResult };
export type { DailyProtocolTvlLazyQueryHookResult };
export type { DailyProtocolTvlQueryResult };
export type { RecentTokenTransfersQueryHookResult };
export type { RecentTokenTransfersLazyQueryHookResult };
export type { RecentTokenTransfersQueryResult };
export type { RecentlySearchedAssetsQueryHookResult };
export type { RecentlySearchedAssetsLazyQueryHookResult };
export type { RecentlySearchedAssetsQueryResult };
export type { TokenSpotPriceQueryHookResult };
export type { TokenSpotPriceLazyQueryHookResult };
export type { TokenSpotPriceQueryResult };
export type { UniswapPricesQueryHookResult };
export type { UniswapPricesLazyQueryHookResult };
export type { UniswapPricesQueryResult };
export type { ActivityWebQueryHookResult };
export type { ActivityWebLazyQueryHookResult };
export type { ActivityWebQueryResult };
export type { OnAssetActivitySubscriptionHookResult };
export type { OnAssetActivitySubscriptionResult };
export type { AllV3TicksQueryHookResult };
export type { AllV3TicksLazyQueryHookResult };
export type { AllV3TicksQueryResult };
export type { AllV4TicksQueryHookResult };
export type { AllV4TicksLazyQueryHookResult };
export type { AllV4TicksQueryResult };
export type { FeeTierDistributionQueryHookResult };
export type { FeeTierDistributionLazyQueryHookResult };
export type { FeeTierDistributionQueryResult };
export type { TokenPromoQueryHookResult };
export type { TokenPromoLazyQueryHookResult };
export type { TokenPromoQueryResult };
export type { CollectionPromoQueryHookResult };
export type { CollectionPromoLazyQueryHookResult };
export type { CollectionPromoQueryResult };
export type { DailyProtocolVolumeQueryHookResult };
export type { DailyProtocolVolumeLazyQueryHookResult };
export type { DailyProtocolVolumeQueryResult };
export type { IsV3SubgraphStaleQueryHookResult };
export type { IsV3SubgraphStaleLazyQueryHookResult };
export type { IsV3SubgraphStaleQueryResult };
export type { CollectionSearchQueryHookResult };
export type { CollectionSearchLazyQueryHookResult };
export type { CollectionSearchQueryResult };
export type { NftDetailsQueryHookResult };
export type { NftDetailsLazyQueryHookResult };
export type { NftDetailsQueryResult };
export type { NftActivityQueryHookResult };
export type { NftActivityLazyQueryHookResult };
export type { NftActivityQueryResult };
export type { NftBalanceQueryHookResult };
export type { NftBalanceLazyQueryHookResult };
export type { NftBalanceQueryResult };
export type { NftRouteQueryHookResult };
export type { NftRouteLazyQueryHookResult };
export type { NftRouteQueryResult };
export type { NftUniversalRouterAddressQueryHookResult };
export type { NftUniversalRouterAddressLazyQueryHookResult };
export type { NftUniversalRouterAddressQueryResult };
export type { TrendingCollectionsQueryHookResult };
export type { TrendingCollectionsLazyQueryHookResult };
export type { TrendingCollectionsQueryResult };
export type { AssetQueryHookResult };
export type { AssetLazyQueryHookResult };
export type { AssetQueryResult };
export type { CollectionQueryHookResult };
export type { CollectionLazyQueryHookResult };
export type { CollectionQueryResult };
export type { V3PoolQueryHookResult };
export type { V3PoolLazyQueryHookResult };
export type { V3PoolQueryResult };
export type { V4PoolQueryHookResult };
export type { V4PoolLazyQueryHookResult };
export type { V4PoolQueryResult };
export type { PoolPriceHistoryQueryHookResult };
export type { PoolPriceHistoryLazyQueryHookResult };
export type { PoolPriceHistoryQueryResult };
export type { PoolVolumeHistoryQueryHookResult };
export type { PoolVolumeHistoryLazyQueryHookResult };
export type { PoolVolumeHistoryQueryResult };
export type { V2PairQueryHookResult };
export type { V2PairLazyQueryHookResult };
export type { V2PairQueryResult };
export type { V4PoolTransactionsQueryHookResult };
export type { V4PoolTransactionsLazyQueryHookResult };
export type { V4PoolTransactionsQueryResult };
export type { V3PoolTransactionsQueryHookResult };
export type { V3PoolTransactionsLazyQueryHookResult };
export type { V3PoolTransactionsQueryResult };
export type { V2PairTransactionsQueryHookResult };
export type { V2PairTransactionsLazyQueryHookResult };
export type { V2PairTransactionsQueryResult };
export type { QuickTokenBalancesWebQueryHookResult };
export type { QuickTokenBalancesWebLazyQueryHookResult };
export type { QuickTokenBalancesWebQueryResult };
export type { SearchPopularTokensWebQueryHookResult };
export type { SearchPopularTokensWebLazyQueryHookResult };
export type { SearchPopularTokensWebQueryResult };
export type { SearchTokensWebQueryHookResult };
export type { SearchTokensWebLazyQueryHookResult };
export type { SearchTokensWebQueryResult };
export type { TokenWebQueryHookResult };
export type { TokenWebLazyQueryHookResult };
export type { TokenWebQueryResult };
export type { TokenProjectWebQueryHookResult };
export type { TokenProjectWebLazyQueryHookResult };
export type { TokenProjectWebQueryResult };
export type { TokenPriceQueryHookResult };
export type { TokenPriceLazyQueryHookResult };
export type { TokenPriceQueryResult };
export type { TokenHistoricalVolumesQueryHookResult };
export type { TokenHistoricalVolumesLazyQueryHookResult };
export type { TokenHistoricalVolumesQueryResult };
export type { TokenHistoricalTvlsQueryHookResult };
export type { TokenHistoricalTvlsLazyQueryHookResult };
export type { TokenHistoricalTvlsQueryResult };
export type { V4TokenTransactionsQueryHookResult };
export type { V4TokenTransactionsLazyQueryHookResult };
export type { V4TokenTransactionsQueryResult };
export type { V3TokenTransactionsQueryHookResult };
export type { V3TokenTransactionsLazyQueryHookResult };
export type { V3TokenTransactionsQueryResult };
export type { V2TokenTransactionsQueryHookResult };
export type { V2TokenTransactionsLazyQueryHookResult };
export type { V2TokenTransactionsQueryResult };
export type { TopV4PoolsQueryHookResult };
export type { TopV4PoolsLazyQueryHookResult };
export type { TopV4PoolsQueryResult };
export type { TopV3PoolsQueryHookResult };
export type { TopV3PoolsLazyQueryHookResult };
export type { TopV3PoolsQueryResult };
export type { TopV2PairsQueryHookResult };
export type { TopV2PairsLazyQueryHookResult };
export type { TopV2PairsQueryResult };
export type { TransactionNotificationQueryHookResult };
export type { TransactionNotificationLazyQueryHookResult };
export type { TransactionNotificationQueryResult };
export type { V4TransactionsQueryHookResult };
export type { V4TransactionsLazyQueryHookResult };
export type { V4TransactionsQueryResult };
export type { V3TransactionsQueryHookResult };
export type { V3TransactionsLazyQueryHookResult };
export type { V3TransactionsQueryResult };
export type { V2TransactionsQueryHookResult };
export type { V2TransactionsLazyQueryHookResult };
export type { V2TransactionsQueryResult };
export type { TypeResolveFn };
export type { EthereumAddressScalarConfig };

// Re-export all enums
export { Chain };
export { Currency };
export { HistoryDuration };
export { ProtocolVersion };
export { PoolTransactionType };
export { ProtectionResult };
export { ProtectionAttackType };
export { TokenStandard };
export { SafetyLevel };
export { ActivityType };
export { AssetActivitySwitch };
export { TransactionStatus };
export { TransactionType };
export { TransactionDirection };
export { SwapOrderStatus };
export { SwapOrderType };
export { NftStandard };
export { PriceSource };
export { HighLow };
export { TokenSortableField };
export { CollectionSortableField };
export { MediaType };
export { NftActivityType };
export { NftAssetSortableField };
export { NftMarketplace };
export { NftRarityProvider };
export { OrderStatus };
export { OrderType };
export { PoolTransactionSortableField };
export { SubscriptionType };
export { TokenTradeType };

// GraphQL __typename enum (defined in graphqlTypename.ts, not in frontend)
export { GraphQLTypename } from './graphqlTypename.js';
