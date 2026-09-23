import type { PersistState, PersistedState } from 'redux-persist'
import type { RankingType } from 'uniswap/src/data/types'
import type { FiatCurrency } from 'uniswap/src/features/fiatCurrency/constants'
import type { Language } from 'uniswap/src/features/language/constants'
import type { Account } from 'wallet/src/features/wallet/accounts/types'

/** Legacy account rows may still carry `pending` until activatePendingAccounts runs. */
export type LegacyMigrationAccount = Account & { pending?: boolean }

export type LegacyWalletSlice = {
  accounts?: Record<string, LegacyMigrationAccount>
  activeAccountAddress?: string | null
  settings?: {
    hideSpamTokens?: boolean
    hideSmallBalances?: boolean
    nftViewType?: unknown
    tokensOrderBy?: RankingType
    [key: string]: unknown
  }
  isUnlocked?: boolean
  [key: string]: unknown
}

export type LegacyTransactionDetails = {
  options?: { request?: Record<string, unknown> }
  routing?: string
  [key: string]: unknown
}

export type LegacyBatchedTransaction = {
  txHashes?: string[]
  requestId?: string
  chainId?: number
  atomic?: boolean
  [key: string]: unknown
}

export type LegacyBehaviorHistorySlice = {
  hasViewedReviewScreen?: unknown
  hasSubmittedHoldToSwap?: unknown
  createdOnboardingRedesignAccount?: boolean
  hasViewedWelcomeWalletCard?: unknown
  extensionBetaFeedbackState?: unknown
  extensionOnboardingState?: unknown
  hasViewedUniconV2IntroModal?: unknown
  hasUsedExplore?: unknown
  [key: string]: unknown
}

export type LegacyFavoritesSlice = {
  tokens?: unknown
  watchedAddresses?: string[]
  tokensVisibility?: unknown
  nftsVisibility?: unknown
  [key: string]: unknown
}

export type LegacyTokensSlice = {
  dismissedWarningTokens?: Record<string, boolean>
  dismissedTokenWarnings?: Record<string, Record<string, { address: string; chainId: number }>>
  [key: string]: unknown
}

/**
 * Known slices on persisted wallet/mobile/extension state during migrations.
 * App schemas also carry extra keys (telemetry, modals, …) — allowed via index signature.
 */
export type WalletMigrationState = {
  _persist?: PersistState
  wallet?: LegacyWalletSlice
  transactions?: Record<string, Record<string, Record<string, LegacyTransactionDetails>>>
  behaviorHistory?: LegacyBehaviorHistorySlice
  favorites?: LegacyFavoritesSlice
  tokens?: LegacyTokensSlice
  appearanceSettings?: {
    hapticsEnabled?: boolean
    selectedAppearanceSettings?: string
    [key: string]: unknown
  }
  userSettings?: {
    hideSpamTokens?: boolean
    hideSmallBalances?: boolean
    currentLanguage?: Language | string
    currentCurrency?: FiatCurrency | string
    [key: string]: unknown
  }
  languageSettings?: { currentLanguage?: Language | string; [key: string]: unknown }
  fiatCurrencySettings?: { currentCurrency?: FiatCurrency | string; [key: string]: unknown }
  transactionSettings?: Record<string, unknown>
  batchedTransactions?: Record<string, LegacyBatchedTransaction>
  visibility?: {
    positions?: Record<string, unknown>
    tokens?: unknown
    nfts?: unknown
  }
  [key: string]: unknown
}

/** redux-persist {@link MigrationManifest} entry for shared wallet migrations. */
export type WalletMigrationFn = (state: PersistedState) => PersistedState

/**
 * Run slice logic only when redux-persist passes an object payload (see createMigrate).
 */
export function runWalletMigration(
  state: PersistedState,
  migrate: (state: WalletMigrationState) => WalletMigrationState,
): PersistedState {
  if (!state || typeof state !== 'object') {
    return state
  }
  return migrate(state as WalletMigrationState) as PersistedState
}

/** Cast test fixtures to redux-persist input. */
export function asPersistedMigrationState(state: WalletMigrationState): PersistedState {
  return state as PersistedState
}

/** Narrow migration output in tests (migrations always return object state in these suites). */
export function assertWalletMigrationState(state: PersistedState): WalletMigrationState {
  if (!state || typeof state !== 'object') {
    throw new Error('Expected wallet migration state object')
  }
  return state as WalletMigrationState
}

export function applyWalletMigration(
  migration: WalletMigrationFn,
  state: WalletMigrationState,
): WalletMigrationState {
  return assertWalletMigrationState(migration(asPersistedMigrationState(state)))
}

export function readWalletSlice(state: WalletMigrationState): LegacyWalletSlice | undefined {
  return state.wallet
}

export function migrationAccounts(
  state: WalletMigrationState,
): Record<string, LegacyMigrationAccount> {
  return state.wallet?.accounts ?? {}
}
