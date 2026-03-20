/**
 * GraphQL Input Type Definitions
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
import type { ContractInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { CurrencyAmountInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { InputMaybe } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ActivityDetailsInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AmountInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ApplicationContractInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AssetActivityInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { AssetChangeInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { DimensionsInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { ImageInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftActivityFilterInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftApprovalInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftApproveForAllInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftAssetInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftAssetTraitInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftAssetsFilterInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftBalanceAssetInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftBalancesFilterInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftCollectionsFilterInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftContractInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftTradeInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { NftTransferInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OffRampServiceProviderInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OffRampTransactionDetailsInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OffRampTransferInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OnRampServiceProviderInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OnRampTransactionDetailsInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OnRampTransactionsAuth } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { OnRampTransferInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PairInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PermitDetailsInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PermitInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { PoolInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { SwapOrderDetailsInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenAmountInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenApprovalInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenAssetInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenTradeInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenTradeRouteInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenTradeRoutesInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TokenTransferInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TradePoolInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';
import type { TransactionDetailsInput } from '../../../packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.js';

// Re-export all types
export type { ContractInput };
export type { CurrencyAmountInput };
export type { InputMaybe };
export type { ActivityDetailsInput };
export type { AmountInput };
export type { ApplicationContractInput };
export type { AssetActivityInput };
export type { AssetChangeInput };
export type { DimensionsInput };
export type { ImageInput };
export type { NftActivityFilterInput };
export type { NftApprovalInput };
export type { NftApproveForAllInput };
export type { NftAssetInput };
export type { NftAssetTraitInput };
export type { NftAssetsFilterInput };
export type { NftBalanceAssetInput };
export type { NftBalancesFilterInput };
export type { NftCollectionInput };
export type { NftCollectionsFilterInput };
export type { NftContractInput };
export type { NftTradeInput };
export type { NftTransferInput };
export type { OffRampServiceProviderInput };
export type { OffRampTransactionDetailsInput };
export type { OffRampTransferInput };
export type { OnRampServiceProviderInput };
export type { OnRampTransactionDetailsInput };
export type { OnRampTransactionsAuth };
export type { OnRampTransferInput };
export type { PairInput };
export type { PermitDetailsInput };
export type { PermitInput };
export type { PoolInput };
export type { SwapOrderDetailsInput };
export type { TokenAmountInput };
export type { TokenApprovalInput };
export type { TokenAssetInput };
export type { TokenInput };
export type { TokenTradeInput };
export type { TokenTradeRouteInput };
export type { TokenTradeRoutesInput };
export type { TokenTransferInput };
export type { TradePoolInput };
export type { TransactionDetailsInput };

