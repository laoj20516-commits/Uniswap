/**
 * ConnectRPC Type Definitions
 *
 * ⚠️  AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
 *
 * This file re-exports types from ConnectRPC service definitions found in:
 * packages/uniswap/src/data/rest/*.ts files
 *
 * Types are imported from @uniswap/client-* packages.
 *
 * To regenerate, run:
 *   yarn sync:connectrpc-types
 *
 * Note: Type-only imports are used (erased at compile time).
 */

// Type-only imports from ConnectRPC service definitions
import type {
  Action,
  AuthenticationTypes,
  ChallengeResponse,
  CreateWalletResponse,
  DeleteAuthenticatorResponse,
  DisconnectWalletResponse,
  ExportSeedPhraseResponse,
  ListAuthenticatorsResponse,
  RegisterNewAuthenticatorResponse,
  RegistrationOptions,
  SecuredChallengeResponse,
  SignMessagesResponse,
  SignTransactionsResponse,
  SignTypedDataBatchResponse,
  WalletSigninResponse,
} from '@uniswap/client-embeddedwallet/dist/uniswap/embeddedwallet/v1/service_pb.js';

import type {
  ExploreStatsRequest,
  ExploreStatsResponse,
  ProtectionInfo,
  ProtocolStatsRequest,
  ProtocolStatsResponse,
  TokenRankingsRequest,
  TokenRankingsResponse,
  TokenRankingsStat,
} from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb.js';

import type {
  GetPairRequest,
  GetPairResponse,
  GetPoolRequest,
  GetPoolResponse,
  GetPositionRequest,
  GetPositionResponse,
  GetRewardsRequest,
  GetRewardsResponse,
  ListPoolsRequest,
  ListPoolsResponse,
  ListPositionsRequest,
  ListPositionsResponse,
} from '@uniswap/client-pools/dist/pools/v1/api_pb.js';

import type {
  SearchTokensRequest,
  SearchTokensResponse,
  Token,
} from '@uniswap/client-search/dist/search/v1/api_pb.js';

import type {
  ProxyRequest,
  ProxyResponse,
} from '../../../packages/uniswap/src/data/rest/conversionTracking/api/api_pb.js';

// Re-export all types
export type { Action };
export type { AuthenticationTypes };
export type { ChallengeResponse };
export type { CreateWalletResponse };
export type { DeleteAuthenticatorResponse };
export type { DisconnectWalletResponse };
export type { ExploreStatsRequest };
export type { ExploreStatsResponse };
export type { ExportSeedPhraseResponse };
export type { GetPairRequest };
export type { GetPairResponse };
export type { GetPoolRequest };
export type { GetPoolResponse };
export type { GetPositionRequest };
export type { GetPositionResponse };
export type { GetRewardsRequest };
export type { GetRewardsResponse };
export type { ListAuthenticatorsResponse };
export type { ListPoolsRequest };
export type { ListPoolsResponse };
export type { ListPositionsRequest };
export type { ListPositionsResponse };
export type { ProtectionInfo };
export type { ProtocolStatsRequest };
export type { ProtocolStatsResponse };
export type { RegisterNewAuthenticatorResponse };
export type { RegistrationOptions };
export type { SearchTokensRequest };
export type { SearchTokensResponse };
export type { SecuredChallengeResponse };
export type { SignMessagesResponse };
export type { SignTransactionsResponse };
export type { SignTypedDataBatchResponse };
export type { Token };
export type { TokenRankingsRequest };
export type { TokenRankingsResponse };
export type { ProxyRequest };
export type { ProxyResponse };
export type { TokenRankingsStat };
export type { WalletSigninResponse };
