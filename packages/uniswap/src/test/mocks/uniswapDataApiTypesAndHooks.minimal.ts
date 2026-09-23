/**
 * Minimal test stub for `uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks`.
 * Exports `Chain` (must match codegen string values for chainInfo / toGraphQLChain) and tick query
 * hooks as `jest.fn` — avoids loading the full GraphQL bundle in narrow tests.
 *
 * Also includes **narrow documents + enums + lazy/subscription hooks** needed when a suite
 * `jest.mock`s this module while still mounting `AppTestProviders` (`TokenDocument`, portfolio/activity
 * lazy queries, `useOnAssetActivitySubscription`).
 *
 * Jest preset `clearMocks: true` clears `mockImplementation` on exported `jest.fn` hooks; suites that
 * mount `AppTestProviders` should call {@link wireDefaultAppTestProviderGqlHooks} in `beforeEach`
 * (see `useFilterPossiblyMaliciousPositions.test.ts`, `usePoolActiveLiquidity.integration.test.tsx`).
 *
 * For production types and hooks, use the generated module under `__generated__/` (see codegen).
 */
import { gql } from '@apollo/client'

/** Used by `graphql/data/util.tsx` when this stub replaces codegen (e.g. `AppTestProviders` under minimal). */
export enum HistoryDuration {
  Day = 'DAY',
  FiveMinute = 'FIVE_MINUTE',
  Hour = 'HOUR',
  Max = 'MAX',
  Month = 'MONTH',
  Week = 'WEEK',
  Year = 'YEAR',
}

export enum PriceSource {
  SubgraphV2 = 'SUBGRAPH_V2',
  SubgraphV3 = 'SUBGRAPH_V3',
  SubgraphV4 = 'SUBGRAPH_V4',
  UniswapX = 'UNISWAP_X',
}

/** `MiniPortfolio/constants` keys transaction copy by GraphQL status. */
export enum TransactionStatus {
  Confirmed = 'CONFIRMED',
  Failed = 'FAILED',
  Pending = 'PENDING',
}

export enum SwapOrderStatus {
  Cancelled = 'CANCELLED',
  Error = 'ERROR',
  Expired = 'EXPIRED',
  Filled = 'FILLED',
  InsufficientFunds = 'INSUFFICIENT_FUNDS',
  Open = 'OPEN',
}

export enum SwapOrderType {
  Dutch = 'DUTCH',
  DutchV2 = 'DUTCH_V2',
  DutchV3 = 'DUTCH_V3',
  Limit = 'LIMIT',
  Priority = 'PRIORITY',
}

/** GraphQL `TransactionType` (activity / portfolio); keep in sync with codegen. */
export enum TransactionType {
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
  Withdraw = 'WITHDRAW',
}

export enum Chain {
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
  Monad = 'MONAD',
  Optimism = 'OPTIMISM',
  Polygon = 'POLYGON',
  Solana = 'SOLANA',
  Soneium = 'SONEIUM',
  Unichain = 'UNICHAIN',
  UnknownChain = 'UNKNOWN_CHAIN',
  Worldchain = 'WORLDCHAIN',
  XLayer = 'X_LAYER',
  Zksync = 'ZKSYNC',
  Zora = 'ZORA',
}

export enum ProtectionAttackType {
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
  UnstableTokenPrice = 'UNSTABLE_TOKEN_PRICE',
}

export enum ProtectionResult {
  Benign = 'BENIGN',
  Malicious = 'MALICIOUS',
  Spam = 'SPAM',
  Unknown = 'UNKNOWN',
  Warning = 'WARNING',
}

export enum SafetyLevel {
  Blocked = 'BLOCKED',
  MediumWarning = 'MEDIUM_WARNING',
  StrongWarning = 'STRONG_WARNING',
  Verified = 'VERIFIED',
}

export enum TokenStandard {
  Erc20 = 'ERC20',
  Native = 'NATIVE',
}

/** Operation names align with codegen so `MockedProvider` + `variableMatcher` stay consistent. */
export const TokenDocument = gql`
  query Token($chain: Chain!, $address: String) {
    token(chain: $chain, address: $address) {
      id
    }
  }
`

export const PortfolioBalancesDocument = gql`
  query PortfolioBalances(
    $ownerAddress: String!
    $valueModifiers: [PortfolioValueModifier!]
    $chains: [Chain!]!
  ) {
    portfolios(ownerAddresses: [$ownerAddress], chains: $chains, valueModifiers: $valueModifiers) {
      id
    }
  }
`

export const ActivityWebDocument = gql`
  query ActivityWeb(
    $account: String!
    $chains: [Chain!]!
    $onRampTransactionIDs: [String!]
    $offRampTransactionIDs: [String!]
    $includeOffChain: Boolean!
  ) {
    portfolios(ownerAddresses: [$account], chains: $chains) {
      id
    }
  }
`

export const OnAssetActivityDocument = gql`
  subscription OnAssetActivity($subscriptionId: ID!, $account: String!) {
    onAssetActivity(subscriptionId: $subscriptionId, addresses: [$account]) {
      id
    }
  }
`

export type ContractInput = { chain: Chain; address?: string | null }

export type TokenQuery = { token?: unknown | null }

export type TokenQueryVariables = { chain: Chain; address?: string | null }

export type TokenProjectsQuery = { tokenProjects?: unknown }

export type ActivityWebQueryResult = {
  loading: boolean
  data?: { portfolios?: unknown[] }
  error?: Error
}

export type PortfolioBalancesQueryResult = {
  loading: boolean
  data?: { portfolios?: unknown[] }
  error?: Error
}

/** Loose token shape for `gqlTokenToCurrencyInfo` / tests; not a full GraphQL `Token` type. */
export type Token = Record<string, unknown>

export const useActivityWebLazyQuery = jest.fn()
export const usePortfolioBalancesLazyQuery = jest.fn()
export const useOnAssetActivitySubscription = jest.fn()

/**
 * Re-bind lazy/subscription hooks after Jest `clearMocks` (preset `clearMocks: true`) wipes
 * `mockImplementation` on `jest.fn` instances exported from this module.
 */
export function wireDefaultAppTestProviderGqlHooks(): void {
  const emptyLazyExecute = jest.fn().mockResolvedValue({ data: { portfolios: [] } })
  const emptyActivityQuery = {
    loading: false,
    data: { portfolios: [] },
    error: undefined,
    refetch: jest.fn(),
    fetchMore: jest.fn(),
    networkStatus: 7,
    called: true,
  }
  const emptyPortfolioBalancesQuery = {
    loading: false,
    data: { portfolios: [] },
    error: undefined,
    refetch: jest.fn(),
    fetchMore: jest.fn(),
    networkStatus: 7,
    called: true,
  }
  useActivityWebLazyQuery.mockImplementation(() => [emptyLazyExecute, emptyActivityQuery])
  usePortfolioBalancesLazyQuery.mockImplementation(() => [
    emptyLazyExecute,
    emptyPortfolioBalancesQuery,
  ])
  useOnAssetActivitySubscription.mockImplementation(() => ({
    data: undefined,
    loading: false,
    error: undefined,
  }))
}

wireDefaultAppTestProviderGqlHooks()

export const useAllV3TicksQuery = jest.fn()
export const useAllV4TicksQuery = jest.fn()
