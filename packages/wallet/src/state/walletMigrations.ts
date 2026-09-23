import type { PersistedState } from 'redux-persist'
import { RankingType } from 'uniswap/src/data/types'
import { AccountType } from 'uniswap/src/features/accounts/types'
import { FiatCurrency } from 'uniswap/src/features/fiatCurrency/constants'
import { Language } from 'uniswap/src/features/language/constants'
import { BasicTokenInfo, SerializedTokenMap } from 'uniswap/src/features/tokens/slice/types'
import {
  initialTransactionSettingsState,
  TransactionSettingKey,
  type TransactionSettingsState,
} from 'uniswap/src/features/transactions/components/settings/slice'
import { CurrencyId } from 'uniswap/src/types/currency'
import { areAddressesEqual } from 'uniswap/src/utils/addresses'
import { currencyIdToAddress, currencyIdToChain } from 'uniswap/src/utils/currencyId'
import {
  readWalletSlice,
  runWalletMigration,
  type LegacyBatchedTransaction,
  type LegacyMigrationAccount,
  type WalletMigrationState,
} from 'wallet/src/state/walletMigrationTypes'

// Mobile: 63
// Extension: 0
export function removeWalletIsUnlockedState(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const newState = { ...migrationState }
    delete newState?.wallet?.isUnlocked
    return newState
  })
}

// Mobile: 64
// Extension: 1
export function removeUniconV2BehaviorState(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const newState = { ...migrationState }
    delete newState?.behaviorHistory?.hasViewedUniconV2IntroModal
    return newState
  })
}

// Mobile: 65
// Extension: 2
export function addRoutingFieldToTransactions(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const oldTransactionState = migrationState.transactions
    if (!oldTransactionState) {
      return migrationState
    }

    const newTransactionState: WalletMigrationState['transactions'] = {}

    const addresses = Object.keys(oldTransactionState ?? {})
    for (const address of addresses) {
      const chainIds = Object.keys(oldTransactionState[address] ?? {})
      for (const chainId of chainIds) {
        const transactions = oldTransactionState[address]?.[chainId]
        const txIds = Object.keys(transactions ?? {})

        for (const txId of txIds) {
          const txDetails = transactions?.[txId]

          if (!txDetails) {
            // we iterate over every chain, need to no-op on some combinations
            continue
          }

          txDetails.options ??= { request: {} }

          newTransactionState[address] ??= {}
          newTransactionState[address][chainId] ??= {}
          // 'CLASSIC' comes from trading API Routing.Classic enum. It is hardcoded here as a string for safety incase the enum changes.
          newTransactionState[address][chainId][txId] = { routing: 'CLASSIC', ...txDetails }
        }
      }
    }
    return { ...migrationState, transactions: newTransactionState }
  })
}

// Mobile: 66
// Extension: 3
// Activates redux pending accounts as a result of migration to OnbardingContext.tsx. Migration rulses:
// 1. if there’s a view only pending account, always activate it
// 2. if there’s a signer pending account and it
//     a. has the same mnemonic id as the active account, always activate it unless:
//         1. if there’s more than 6, only activate the oldest/newest 3. delete the rest
//     b. has a different mnemonic id as the active account, always delete it
export function activatePendingAccounts(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const wallet = readWalletSlice(migrationState)
    if (!wallet) {
      return migrationState
    }

    const MAX_WALLET_IMPORT = 6

    const { accounts = {} as Record<string, LegacyMigrationAccount>, activeAccountAddress } = wallet
    const activeAccount = activeAccountAddress ? accounts[activeAccountAddress] : undefined

    const getActiveSignerAccountWalletsForActivation = (): string[] => {
      if (!activeAccountAddress || !activeAccount || activeAccount.type === AccountType.Readonly) {
        return []
      }

      const activeSignerAccountPendingWallets = Object.values(accounts).filter(
        (account: LegacyMigrationAccount) =>
          account.type === AccountType.SignerMnemonic &&
          account.mnemonicId === activeAccount.mnemonicId &&
          account.pending === true,
      )

      if (activeSignerAccountPendingWallets.length > MAX_WALLET_IMPORT) {
        // sorted active signer account pending addresses from the oldest to the newest
        const sortedActiveSignerAccountPendingWallets = activeSignerAccountPendingWallets
          .sort((a, b) => a.timeImportedMs - b.timeImportedMs)
          .map((account) => account.address)

        const firstThreeAndLastThreeAddresses = [
          ...sortedActiveSignerAccountPendingWallets.slice(0, MAX_WALLET_IMPORT / 2),
          ...sortedActiveSignerAccountPendingWallets.slice(-MAX_WALLET_IMPORT / 2),
        ]
        return firstThreeAndLastThreeAddresses
      } else {
        return activeSignerAccountPendingWallets.map((account) => account.address)
      }
    }

    const pendingSignerAccountsForActivation = getActiveSignerAccountWalletsForActivation()

    const isActiveSignerAccountPendingWalletForActivation = (
      account: LegacyMigrationAccount,
    ): boolean => pendingSignerAccountsForActivation.includes(account.address)

    const isNonPendingSignerAccount = (account: LegacyMigrationAccount): boolean =>
      account.type === AccountType.SignerMnemonic && !account.pending

    const isReadOnlyAccount = (account: LegacyMigrationAccount): boolean =>
      account.type === AccountType.Readonly

    const isCurrentlyActive = (account: LegacyMigrationAccount): boolean =>
      account.address === activeAccountAddress

    const filteredNonPendingAccounts: Record<string, LegacyMigrationAccount> = {}

    Object.values(accounts).forEach((account: LegacyMigrationAccount) => {
      if (
        isActiveSignerAccountPendingWalletForActivation(account) ||
        isNonPendingSignerAccount(account) ||
        isReadOnlyAccount(account) ||
        isCurrentlyActive(account)
      ) {
        delete account.pending
        filteredNonPendingAccounts[account.address] = account
      }
    })

    const firstActiveWalletAddress = Object.keys(filteredNonPendingAccounts)[0]
    const isAnyWallet = Object.keys(filteredNonPendingAccounts).length > 0

    return {
      ...migrationState,
      wallet: {
        ...migrationState.wallet,
        activeAccountAddress: isAnyWallet ? activeAccountAddress || firstActiveWalletAddress : null,
        accounts: filteredNonPendingAccounts,
      },
    }
  })
}

// Mobile: 68
// Extension: 5
export function deleteBetaOnboardingState(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const newState = { ...migrationState }
    delete newState?.behaviorHistory?.extensionBetaFeedbackState
    return newState
  })
}

export function deleteExtensionOnboardingState(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const newState = { ...migrationState }
    delete newState?.behaviorHistory?.extensionOnboardingState
    return newState
  })
}

// default watched wallets that were removed as defaults
const VITALIK_ETH_ADDRESS = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'
export const HAYDEN_ETH_ADDRESS = '0x50EC05ADe8280758E2077fcBC08D878D4aef79C3'

// Mobile: 70
// Extension: 7
export function deleteDefaultFavoritesFromFavoritesState(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const newState = { ...migrationState }

    const filteredWatchedAddresses = newState.favorites?.watchedAddresses?.filter(
      (address: string) =>
        !areAddressesEqual(address as Address, VITALIK_ETH_ADDRESS as Address) &&
        !areAddressesEqual(address as Address, HAYDEN_ETH_ADDRESS as Address),
    )

    return {
      ...newState,
      favorites: {
        ...newState.favorites,
        watchedAddresses: filteredWatchedAddresses,
      },
    }
  })
}

// Mobile: 71
// Extension: 8
export function addHapticSetting(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const newState = { ...migrationState }

    newState.appearanceSettings = {
      ...newState.appearanceSettings,
      hapticsEnabled: true,
    }

    return newState
  })
}

// Mobile: 72
// Extension: 9
export function addExploreAndWelcomeBehaviorHistory(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => ({
    ...migrationState,
    behaviorHistory: {
      ...migrationState.behaviorHistory,
      hasViewedWelcomeWalletCard: false,
      hasUsedExplore: false,
    },
  }))
}

// Mobile: 73
// Extension: 10
export function moveUserSettings(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const newState = {
      ...migrationState,
      userSettings: {
        hideSmallBalances:
          migrationState.wallet?.settings?.hideSmallBalances === false ? false : true,
        hideSpamTokens: migrationState.wallet?.settings?.hideSpamTokens === false ? false : true,
      },
    }

    // Delete migrated settings
    delete newState.wallet?.settings?.hideSmallBalances
    delete newState.wallet?.settings?.hideSpamTokens

    // Delete unused settings
    delete newState.wallet?.settings?.nftViewType
    return newState
  })
}

// Mobile: 75
// Extension: 11
export function deleteHoldToSwapBehaviorHistory(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const newState = { ...migrationState }
    delete newState.behaviorHistory?.hasViewedReviewScreen
    delete newState.behaviorHistory?.hasSubmittedHoldToSwap
    return newState
  })
}

// Mobile: 76
// Extension: 12
export function addCreatedOnboardingRedesignAccountBehaviorHistory(
  state: PersistedState,
): PersistedState {
  return runWalletMigration(state, (migrationState) => ({
    ...migrationState,
    behaviorHistory: {
      ...migrationState.behaviorHistory,
      createdOnboardingRedesignAccount: false,
    },
  }))
}

export function moveDismissedTokenWarnings(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    // Don't migrate if the state doesn't exist
    if (typeof migrationState.tokens?.dismissedWarningTokens !== 'object') {
      return migrationState
    }

    // Translate old warning
    const newWarnings: SerializedTokenMap = {}
    Object.keys(migrationState.tokens.dismissedWarningTokens).forEach((currencyId: CurrencyId) => {
      const chainId = currencyIdToChain(currencyId)
      const address = currencyIdToAddress(currencyId)
      if (chainId) {
        const serializedToken: BasicTokenInfo = {
          chainId,
          address,
        }
        newWarnings[chainId] = newWarnings[chainId] || {}
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        newWarnings[chainId]![address] = serializedToken
      }
    })

    // Replace old warnings with new warnings
    return {
      ...migrationState,
      tokens: {
        dismissedTokenWarnings: newWarnings,
      },
    }
  })
}

export function moveLanguageSetting(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const newState = {
      ...migrationState,
      languageSettings: undefined,
      userSettings: {
        ...migrationState.userSettings,
        currentLanguage: migrationState.languageSettings?.currentLanguage ?? Language.English,
      },
    }

    delete newState.languageSettings

    return newState
  })
}

export function moveCurrencySetting(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const newState = {
      ...migrationState,
      fiatCurrencySettings: undefined,
      userSettings: {
        ...migrationState.userSettings,
        currentCurrency:
          migrationState.fiatCurrencySettings?.currentCurrency ?? FiatCurrency.UnitedStatesDollar,
      },
    }

    delete newState.fiatCurrencySettings

    return newState
  })
}

export function updateExploreOrderByType(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => ({
    ...migrationState,
    wallet: {
      ...migrationState.wallet,
      settings: {
        ...migrationState.wallet?.settings,
        tokensOrderBy: RankingType.Volume,
      },
    },
  }))
}

// Mobile: 81
// Extension: 17
export function removeCreatedOnboardingRedesignAccountBehaviorHistory(
  state: PersistedState,
): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const newState = {
      ...migrationState,
      behaviorHistory: {
        ...migrationState.behaviorHistory,
        createdOnboardingRedesignAccount: undefined,
      },
    }

    delete newState.behaviorHistory?.createdOnboardingRedesignAccount
    return newState
  })
}

// Mobile: 84
// Extension: 18
export function deleteWelcomeWalletCardBehaviorHistory(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const newState = { ...migrationState }
    delete newState.behaviorHistory?.hasViewedWelcomeWalletCard
    return newState
  })
}

// Mobile: 85
// Extension: 19
export function moveTokenAndNFTVisibility(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const newState = {
      ...migrationState,
      visibility: {
        ...migrationState.visibility,
        positions: {},
        tokens: migrationState.favorites?.tokensVisibility,
        nfts: migrationState.favorites?.nftsVisibility,
      },
      favorites: {
        ...migrationState.favorites,
        tokensVisibility: undefined,
        nftsVisibility: undefined,
      },
    }
    delete newState.favorites?.tokensVisibility
    delete newState.favorites?.nftsVisibility
    return newState
  })
}

// Mobile: 86
// Extension: 22
export function addBatchedTransactions(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => ({
    ...migrationState,
    batchedTransactions: {},
  }))
}

/** Backfill `atomic` on legacy `batchedTransactions` rows (single tx ⇒ true). */
export function backfillBatchedTransactionAtomic(state: PersistedState): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const batched = migrationState.batchedTransactions
    if (!batched || typeof batched !== 'object' || Array.isArray(batched)) {
      return migrationState
    }
    const next: Record<string, LegacyBatchedTransaction> = { ...batched }
    let changed = false
    for (const id of Object.keys(next)) {
      const batch = next[id]
      if (batch && batch.atomic === undefined && Array.isArray(batch.txHashes)) {
        const txHashes = batch.txHashes
        next[id] = { ...batch, atomic: txHashes.length <= 1 }
        changed = true
      }
    }
    return changed ? { ...migrationState, batchedTransactions: next } : migrationState
  })
}

/**
 * Merge oneClickSwapEnabled / oneClickSwapOverrideDisabled defaults into transactionSettings
 * so old persisted state (without these fields) gets "default on, no override" after migration.
 */
export function mergeOneClickSwapTransactionSettingsDefaults(
  state: PersistedState,
): PersistedState {
  return runWalletMigration(state, (migrationState) => {
    const newState = { ...migrationState }
    const ts = newState.transactionSettings
    if (!ts || typeof ts !== 'object') {
      return newState
    }

    const keys: TransactionSettingKey[] = [TransactionSettingKey.Swap, TransactionSettingKey.LP]
    newState.transactionSettings = { ...ts }
    for (const key of keys) {
      const current = ts[key] as TransactionSettingsState | undefined
      if (!current || typeof current !== 'object') {
        continue
      }
      newState.transactionSettings[key] = {
        ...current,
        oneClickSwapEnabled:
          current.oneClickSwapEnabled ?? initialTransactionSettingsState.oneClickSwapEnabled,
        oneClickSwapOverrideDisabled:
          current.oneClickSwapOverrideDisabled ??
          initialTransactionSettingsState.oneClickSwapOverrideDisabled,
      }
    }
    return newState
  })
}
