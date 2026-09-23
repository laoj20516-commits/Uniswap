/* eslint-disable max-lines */
import { USDC } from 'uniswap/src/constants/tokens'
import { RankingType } from 'uniswap/src/data/types'
import { AccountType } from 'uniswap/src/features/accounts/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { FiatCurrency } from 'uniswap/src/features/fiatCurrency/constants'
import { Language } from 'uniswap/src/features/language/constants'
import { buildCurrencyId } from 'uniswap/src/utils/currencyId'
import {
  applyWalletMigration,
  migrationAccounts,
  type LegacyMigrationAccount,
  type WalletMigrationFn,
  type WalletMigrationState,
} from 'wallet/src/state/walletMigrationTypes'

function applyMigration(
  migration: WalletMigrationFn,
  state: WalletMigrationState,
): WalletMigrationState {
  return applyWalletMigration(migration, state)
}

export function testActivatePendingAccounts(
  migration: WalletMigrationFn,
  prevSchema: WalletMigrationState,
): void {
  // all accounts active
  const SchemaAllActive = {
    ...prevSchema,
    wallet: {
      ...prevSchema.wallet,
      activeAccountAddress: '0xTest0',
      accounts: {
        '0xTest0': {
          type: AccountType.SignerMnemonic,
          address: '0xTest0',
          mnemonicId: '111',
          name: 'Test Account 1',
          pending: false,
          derivationIndex: 0,
          timeImportedMs: 1,
          pushNotificationsEnabled: true,
        },
        '0xTest1': {
          type: AccountType.SignerMnemonic,
          address: '0xTest1',
          mnemonicId: '111',
          name: 'Test Account 2',
          derivationIndex: 1,
          timeImportedMs: 2,
          pushNotificationsEnabled: true,
        },
        '0xTest2': {
          type: AccountType.SignerMnemonic,
          address: '0xTest2',
          mnemonicId: '111',
          name: 'Test Account 3',
          pending: false,
          derivationIndex: 2,
          timeImportedMs: 3,
          pushNotificationsEnabled: true,
        },
        '0xTest3': {
          type: AccountType.Readonly,
          address: '0xTest3',
          name: 'Test Account 4',
          derivationIndex: 0,
          timeImportedMs: 4,
          pushNotificationsEnabled: true,
        },
        '0xTest4': {
          type: AccountType.SignerMnemonic,
          address: '0xTest4',
          mnemonicId: '111',
          name: 'Test Account 5',
          pending: false,
          derivationIndex: 0,
          timeImportedMs: 5,
          pushNotificationsEnabled: true,
        },
        '0xTest5': {
          type: AccountType.SignerMnemonic,
          address: '0xTest5',
          mnemonicId: '222',
          name: 'Test Account 6',
          pending: false,
          derivationIndex: 1,
          timeImportedMs: 6,
          pushNotificationsEnabled: true,
        },
      } as Record<string, LegacyMigrationAccount>,
    },
  }
  const SchemaAllActiveMigrated = applyMigration(migration, SchemaAllActive)

  expect(Object.keys(migrationAccounts(SchemaAllActiveMigrated))).toIncludeSameMembers([
    '0xTest0',
    '0xTest1',
    '0xTest2',
    '0xTest3',
    '0xTest4',
    '0xTest5',
  ])
  Object.values(migrationAccounts(SchemaAllActiveMigrated)).forEach((acc) => {
    expect(acc.pending).toBeUndefined()
  })
  expect(SchemaAllActiveMigrated.wallet?.activeAccountAddress).toBe('0xTest0')

  // no active address and no accounts
  const SchemaNoAccounts = {
    ...prevSchema,
    wallet: {
      ...prevSchema.wallet,
      accounts: {},
    },
  }
  const SchemaNoAccountsMigrated = applyMigration(migration, SchemaNoAccounts)

  expect(Object.keys(migrationAccounts(SchemaNoAccountsMigrated))).toHaveLength(0)
  Object.values(migrationAccounts(SchemaNoAccountsMigrated)).forEach((acc) => {
    expect(acc.pending).toBeUndefined()
  })
  expect(SchemaNoAccountsMigrated.wallet?.activeAccountAddress).toBeNull()

  // active address and no accounts
  const SchemaNoAccountsAndActiveAddress = {
    ...prevSchema,
    activeAccountAddress: '0xTest0',
    wallet: {
      ...prevSchema.wallet,
      accounts: {},
    },
  }
  const SchemaNoAccountsAndActiveAddressMigrated = applyMigration(
    migration,
    SchemaNoAccountsAndActiveAddress,
  )

  expect(Object.keys(migrationAccounts(SchemaNoAccountsAndActiveAddressMigrated))).toHaveLength(0)
  Object.values(migrationAccounts(SchemaNoAccountsAndActiveAddressMigrated)).forEach((acc) => {
    expect(acc.pending).toBeUndefined()
  })
  expect(SchemaNoAccountsAndActiveAddressMigrated.wallet?.activeAccountAddress).toBeNull()

  // no active address and some accounts
  const SchemaNoActiveAddress = {
    ...prevSchema,
    wallet: {
      ...prevSchema.wallet,
      activeAccountAddress: null,
      accounts: {
        '0xTest0': {
          type: AccountType.SignerMnemonic,
          address: '0xTest0',
          mnemonicId: '111',
          name: 'Test Account 1',
          pending: false,
          derivationIndex: 0,
          timeImportedMs: 1,
          pushNotificationsEnabled: true,
        },
        '0xTest1': {
          type: AccountType.SignerMnemonic,
          address: '0xTest1',
          mnemonicId: '111',
          name: 'Test Account 2',
          pending: true,
          derivationIndex: 1,
          timeImportedMs: 2,
          pushNotificationsEnabled: true,
        },
        '0xTest2': {
          type: AccountType.SignerMnemonic,
          address: '0xTest2',
          mnemonicId: '111',
          name: 'Test Account 3',
          pending: true,
          derivationIndex: 2,
          timeImportedMs: 3,
          pushNotificationsEnabled: true,
        },
        '0xTest3': {
          type: AccountType.Readonly,
          address: '0xTest3',
          name: 'Test Account 4',
          timeImportedMs: 4,
          pushNotificationsEnabled: true,
        },
        '0xTest4': {
          type: AccountType.Readonly,
          address: '0xTest4',
          name: 'Test Account 5',
          pending: true,
          timeImportedMs: 5,
          pushNotificationsEnabled: true,
        },
        '0xTest5': {
          type: AccountType.SignerMnemonic,
          address: '0xTest5',
          mnemonicId: '111',
          name: 'Test Account 6',
          pending: true,
          derivationIndex: 0,
          timeImportedMs: 6,
          pushNotificationsEnabled: true,
        },
      } as Record<string, LegacyMigrationAccount>,
    },
  }

  const SchemaNoActiveAddressMigrated = applyMigration(migration, SchemaNoActiveAddress)

  expect(Object.keys(migrationAccounts(SchemaNoActiveAddressMigrated))).toIncludeSameMembers([
    '0xTest0',
    '0xTest3',
    '0xTest4',
  ])
  Object.values(migrationAccounts(SchemaNoActiveAddressMigrated)).forEach((acc) => {
    expect(acc.pending).toBeUndefined()
  })
  expect(SchemaNoActiveAddressMigrated.wallet?.activeAccountAddress).toBeDefined()

  // only view-only accounts
  const SchemaOnlyViewOnly = {
    ...prevSchema,
    wallet: {
      ...prevSchema.wallet,
      activeAccountAddress: '0xTest3',
      accounts: {
        '0xTest3': {
          type: AccountType.Readonly,
          address: '0xTest3',
          name: 'Test Account 4',
          timeImportedMs: 4,
          pushNotificationsEnabled: true,
        },
        '0xTest4': {
          type: AccountType.Readonly,
          address: '0xTest4',
          name: 'Test Account 5',
          pending: true,
          timeImportedMs: 5,
          pushNotificationsEnabled: true,
        },
        '0xTest5': {
          type: AccountType.Readonly,
          address: '0xTest5',
          name: 'Test Account 6',
          pending: true,
          timeImportedMs: 5,
          pushNotificationsEnabled: true,
        },
      } as Record<string, LegacyMigrationAccount>,
    },
  }

  const SchemaOnlyViewOnlyMigrated = applyMigration(migration, SchemaOnlyViewOnly)

  expect(Object.keys(migrationAccounts(SchemaOnlyViewOnlyMigrated))).toIncludeSameMembers([
    '0xTest3',
    '0xTest4',
    '0xTest5',
  ])
  Object.values(migrationAccounts(SchemaOnlyViewOnlyMigrated)).forEach((acc) => {
    expect(acc.pending).toBeUndefined()
  })
  expect(SchemaOnlyViewOnlyMigrated.wallet?.activeAccountAddress).toBe('0xTest3')

  // mixed accounts with a view-only active account address
  const SchemaMixedWithActiveViewOnly = {
    ...prevSchema,
    wallet: {
      ...prevSchema.wallet,
      activeAccountAddress: '0xTest3',
      accounts: {
        '0xTest0': {
          type: AccountType.SignerMnemonic,
          address: '0xTest0',
          mnemonicId: '111',
          name: 'Test Account 1',
          pending: false,
          derivationIndex: 0,
          timeImportedMs: 1,
          pushNotificationsEnabled: true,
        },
        '0xTest1': {
          type: AccountType.SignerMnemonic,
          address: '0xTest1',
          mnemonicId: '111',
          name: 'Test Account 2',
          pending: true,
          derivationIndex: 1,
          timeImportedMs: 2,
          pushNotificationsEnabled: true,
        },
        '0xTest2': {
          type: AccountType.SignerMnemonic,
          address: '0xTest2',
          mnemonicId: '111',
          name: 'Test Account 3',
          pending: true,
          derivationIndex: 2,
          timeImportedMs: 3,
          pushNotificationsEnabled: true,
        },
        '0xTest3': {
          type: AccountType.Readonly,
          address: '0xTest3',
          name: 'Test Account 4',
          timeImportedMs: 4,
          pushNotificationsEnabled: true,
        },
        '0xTest4': {
          type: AccountType.Readonly,
          address: '0xTest4',
          name: 'Test Account 5',
          pending: true,
          timeImportedMs: 5,
          pushNotificationsEnabled: true,
        },
        '0xTest5': {
          type: AccountType.SignerMnemonic,
          address: '0xTest5',
          mnemonicId: '111',
          name: 'Test Account 6',
          derivationIndex: 0,
          timeImportedMs: 6,
          pushNotificationsEnabled: true,
        },
      } as Record<string, LegacyMigrationAccount>,
    },
  }

  const SchemaMixedWithActiveViewOnlyMigrated = applyMigration(
    migration,
    SchemaMixedWithActiveViewOnly,
  )

  expect(
    Object.keys(migrationAccounts(SchemaMixedWithActiveViewOnlyMigrated)),
  ).toIncludeSameMembers(['0xTest0', '0xTest3', '0xTest4', '0xTest5'])
  Object.values(migrationAccounts(SchemaMixedWithActiveViewOnlyMigrated)).forEach((acc) => {
    expect(acc.pending).toBeUndefined()
  })
  expect(SchemaMixedWithActiveViewOnlyMigrated.wallet?.activeAccountAddress).toBe('0xTest3')

  // mixed accounts with a signer active account address and 7 pending accounts
  const Schema7PendingAccounts = {
    ...prevSchema,
    wallet: {
      ...prevSchema.wallet,
      activeAccountAddress: '0xTest0',
      accounts: {
        '0xTest0': {
          type: AccountType.SignerMnemonic,
          address: '0xTest0',
          mnemonicId: '111',
          name: 'Test Account 1',
          pending: false,
          derivationIndex: 0,
          timeImportedMs: 1,
          pushNotificationsEnabled: true,
        },
        '0xTest1': {
          type: AccountType.SignerMnemonic,
          address: '0xTest1',
          mnemonicId: '111',
          name: 'Test Account 2',
          pending: true,
          derivationIndex: 1,
          timeImportedMs: 2,
          pushNotificationsEnabled: true,
        },
        '0xTest2': {
          type: AccountType.SignerMnemonic,
          address: '0xTest2',
          mnemonicId: '111',
          name: 'Test Account 3',
          pending: true,
          derivationIndex: 2,
          timeImportedMs: 3,
          pushNotificationsEnabled: true,
        },
        '0xTest3': {
          type: AccountType.SignerMnemonic,
          address: '0xTest3',
          mnemonicId: '111',
          name: 'Test Account 4',
          pending: true,
          derivationIndex: 3,
          timeImportedMs: 4,
          pushNotificationsEnabled: true,
        },
        '0xTest4': {
          type: AccountType.SignerMnemonic,
          address: '0xTest4',
          mnemonicId: '111',
          name: 'Test Account 5',
          pending: true,
          derivationIndex: 4,
          timeImportedMs: 5,
          pushNotificationsEnabled: true,
        },
        '0xTest5': {
          type: AccountType.SignerMnemonic,
          address: '0xTest5',
          mnemonicId: '111',
          name: 'Test Account 6',
          pending: true,
          derivationIndex: 5,
          timeImportedMs: 6,
          pushNotificationsEnabled: true,
        },
        '0xTest6': {
          type: AccountType.SignerMnemonic,
          address: '0xTest6',
          mnemonicId: '111',
          name: 'Test Account 7',
          pending: true,
          derivationIndex: 6,
          timeImportedMs: 7,
          pushNotificationsEnabled: true,
        },
        '0xTest7': {
          type: AccountType.SignerMnemonic,
          address: '0xTest7',
          mnemonicId: '111',
          name: 'Test Account 8',
          pending: true,
          derivationIndex: 7,
          timeImportedMs: 8,
          pushNotificationsEnabled: true,
        },
      } as Record<string, LegacyMigrationAccount>,
    },
  }

  const Schema7PendingAccountsMigrated = applyMigration(migration, Schema7PendingAccounts)

  expect(Object.keys(migrationAccounts(Schema7PendingAccountsMigrated))).toIncludeSameMembers([
    '0xTest0',
    '0xTest1',
    '0xTest2',
    '0xTest3',
    '0xTest5',
    '0xTest6',
    '0xTest7',
  ])
  Object.values(migrationAccounts(Schema7PendingAccountsMigrated)).forEach((acc) => {
    expect(acc.pending).toBeUndefined()
  })
  expect(Schema7PendingAccountsMigrated.wallet?.activeAccountAddress).toBe('0xTest0')

  // mixed accounts with a signer active account address and 8 pending accounts
  // + active account address account deleted
  const Schema8PendingAccountsActiveAddressInTheMiddle = {
    ...prevSchema,
    wallet: {
      ...prevSchema.wallet,
      activeAccountAddress: '0xTest5',
      accounts: {
        '0xTest0': {
          type: AccountType.SignerMnemonic,
          address: '0xTest0',
          mnemonicId: '111',
          name: 'Test Account 1',
          pending: true,
          derivationIndex: 0,
          timeImportedMs: 1,
          pushNotificationsEnabled: true,
        },
        '0xTest1': {
          type: AccountType.SignerMnemonic,
          address: '0xTest1',
          mnemonicId: '111',
          name: 'Test Account 2',
          pending: false,
          derivationIndex: 1,
          timeImportedMs: 2,
          pushNotificationsEnabled: true,
        },
        '0xTest2': {
          type: AccountType.SignerMnemonic,
          address: '0xTest2',
          mnemonicId: '111',
          name: 'Test Account 3',
          pending: true,
          derivationIndex: 2,
          timeImportedMs: 3,
          pushNotificationsEnabled: true,
        },
        '0xTest3': {
          type: AccountType.SignerMnemonic,
          address: '0xTest3',
          mnemonicId: '111',
          name: 'Test Account 4',
          pending: true,
          derivationIndex: 3,
          timeImportedMs: 4,
          pushNotificationsEnabled: true,
        },
        '0xTest4': {
          type: AccountType.SignerMnemonic,
          address: '0xTest4',
          mnemonicId: '111',
          name: 'Test Account 5',
          pending: true,
          derivationIndex: 4,
          timeImportedMs: 5,
          pushNotificationsEnabled: true,
        },
        '0xTest5': {
          type: AccountType.SignerMnemonic,
          address: '0xTest5',
          mnemonicId: '111',
          name: 'Test Account 6',
          pending: true,
          derivationIndex: 5,
          timeImportedMs: 6,
          pushNotificationsEnabled: true,
        },
        '0xTest6': {
          type: AccountType.SignerMnemonic,
          address: '0xTest6',
          mnemonicId: '111',
          name: 'Test Account 7',
          pending: true,
          derivationIndex: 6,
          timeImportedMs: 7,
          pushNotificationsEnabled: true,
        },
        '0xTest7': {
          type: AccountType.SignerMnemonic,
          address: '0xTest7',
          mnemonicId: '111',
          name: 'Test Account 8',
          pending: true,
          derivationIndex: 7,
          timeImportedMs: 8,
          pushNotificationsEnabled: true,
        },
        '0xTest8': {
          type: AccountType.SignerMnemonic,
          address: '0xTest8',
          mnemonicId: '111',
          name: 'Test Account 9',
          pending: true,
          derivationIndex: 8,
          timeImportedMs: 9,
          pushNotificationsEnabled: true,
        },
      } as Record<string, LegacyMigrationAccount>,
    },
  }

  const Schema8PendingAccountsActiveAddressInTheMiddleMigrated = applyMigration(
    migration,
    Schema8PendingAccountsActiveAddressInTheMiddle,
  )

  expect(
    Object.keys(migrationAccounts(Schema8PendingAccountsActiveAddressInTheMiddleMigrated)),
  ).toIncludeSameMembers([
    '0xTest0',
    '0xTest1',
    '0xTest2',
    '0xTest3',
    '0xTest5',
    '0xTest6',
    '0xTest7',
    '0xTest8',
  ])
  Object.values(migrationAccounts(Schema8PendingAccountsActiveAddressInTheMiddleMigrated)).forEach(
    (acc) => {
      expect(acc.pending).toBeUndefined()
    },
  )
  expect(Schema8PendingAccountsActiveAddressInTheMiddleMigrated.wallet?.activeAccountAddress).toBe(
    '0xTest5',
  )
}

export function testAddedHapticSetting(
  migration: WalletMigrationFn,
  prevSchema: WalletMigrationState,
): void {
  const result = applyMigration(migration, prevSchema)
  expect(result.appearanceSettings?.hapticsEnabled).toEqual(true)
}

export function testMovedUserSettings(
  migration: WalletMigrationFn,
  prevSchema: WalletMigrationState,
): void {
  const result = applyMigration(migration, prevSchema)
  expect(result.wallet?.settings?.hideSpamTokens).toEqual(undefined)
  expect(result.wallet?.settings?.hideSmallBalances).toEqual(undefined)
  expect(result.wallet?.settings?.nftViewType).toEqual(undefined)
  expect(result.userSettings?.hideSpamTokens).toEqual(true)
  expect(result.userSettings?.hideSmallBalances).toEqual(true)
}

export function testRemoveHoldToSwap(
  migration: WalletMigrationFn,
  prevSchema: WalletMigrationState,
): void {
  const result = applyMigration(migration, prevSchema)

  expect(result.behaviorHistory?.hasViewedReviewScreen).toBe(undefined)
  expect(result.behaviorHistory?.hasSubmittedHoldToSwap).toBe(undefined)
}

export function testAddCreatedOnboardingRedesignAccount(
  migration: WalletMigrationFn,
  prevSchema: WalletMigrationState,
): void {
  const result = applyMigration(migration, prevSchema)

  expect(result.behaviorHistory?.createdOnboardingRedesignAccount).toBe(false)
}

export function testRemoveCreatedOnboardingRedesignAccount(
  migration: WalletMigrationFn,
  prevSchema: WalletMigrationState,
): void {
  const result = applyMigration(migration, prevSchema)

  expect(result.behaviorHistory?.createdOnboardingRedesignAccount).toBe(undefined)
}

export function testMovedTokenWarnings(
  migration: WalletMigrationFn,
  prevSchema: WalletMigrationState,
): void {
  const prevSchemaWithWarnings = {
    ...prevSchema,
    tokens: {
      dismissedWarningTokens: {
        [buildCurrencyId(UniverseChainId.Mainnet, USDC.address)]: true,
      },
    },
  }
  const result = applyMigration(migration, prevSchemaWithWarnings)
  expect(result.tokens?.dismissedWarningTokens).toEqual(undefined)
  expect(result.tokens?.dismissedTokenWarnings).toMatchObject({
    [UniverseChainId.Mainnet]: {
      [USDC.address]: {
        chainId: UniverseChainId.Mainnet,
        address: USDC.address,
      },
    },
  })
}

export function testMovedLanguageSetting(
  migration: WalletMigrationFn,
  prevSchema: WalletMigrationState,
): void {
  const result = applyMigration(migration, prevSchema)
  expect(result.languageSettings).toEqual(undefined)
  expect(result.userSettings?.currentLanguage).toEqual(Language.English)
}

export function testMovedCurrencySetting(
  migration: WalletMigrationFn,
  prevSchema: WalletMigrationState,
): void {
  const result = applyMigration(migration, prevSchema)
  expect(result.fiatCurrencySettings).toEqual(undefined)
  expect(result.userSettings?.currentCurrency).toEqual(FiatCurrency.UnitedStatesDollar)
}

export function testUpdateExploreOrderByType(
  migration: WalletMigrationFn,
  prevSchema: WalletMigrationState,
): void {
  const result = applyMigration(migration, prevSchema)
  expect(result.wallet?.settings?.tokensOrderBy).toEqual(RankingType.Volume)
}

export function testUnchecksumDismissedTokenWarningKeys(
  migration: WalletMigrationFn,
  prevSchema: WalletMigrationState,
): void {
  const prevSchemaWithWarnings = {
    ...prevSchema,
    tokens: {
      dismissedTokenWarnings: {
        '1': {
          '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48': {
            address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
            chainId: 1,
          },
          '0x6B175474E89094C44Da98b954EedeAC495271d0F': {
            address: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
            chainId: 1,
          },
        },
        '137': {
          '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174': {
            address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
            chainId: 137,
          },
        },
      },
    },
  }

  const result = applyMigration(migration, prevSchemaWithWarnings)

  // Verify addresses are converted to lowercase
  expect(result.tokens?.dismissedTokenWarnings?.['1']).toHaveProperty(
    '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  )
  expect(result.tokens?.dismissedTokenWarnings?.['1']).toHaveProperty(
    '0x6b175474e89094c44da98b954eedeac495271d0f',
  )
  expect(result.tokens?.dismissedTokenWarnings?.['137']).toHaveProperty(
    '0x2791bca1f2de4661ed88a30c99a7a9449aa84174',
  )

  // Verify the rest of the data structure is maintained
  expect(
    result.tokens?.dismissedTokenWarnings?.['1']?.['0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'],
  ).toEqual({
    address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    chainId: 1,
  })
}

export function testDeleteWelcomeWalletCard(
  migration: WalletMigrationFn,
  prevSchema: WalletMigrationState,
): void {
  const result = applyMigration(migration, prevSchema)
  expect(result.behaviorHistory?.hasViewedWelcomeWalletCard).toBe(undefined)
}

export function testMoveTokenAndNFTVisibility(
  migration: WalletMigrationFn,
  prevSchema: WalletMigrationState,
): void {
  const result = applyMigration(migration, prevSchema)
  expect(result.visibility?.positions).toEqual({})
  expect(result.visibility?.tokens).toEqual(prevSchema.favorites?.tokensVisibility)
  expect(result.visibility?.nfts).toEqual(prevSchema.favorites?.nftsVisibility)
  expect(result.favorites?.tokensVisibility).toBeUndefined()
  expect(result.favorites?.nftsVisibility).toBeUndefined()
}

export function testAddBatchedTransactions(
  migration: WalletMigrationFn,
  prevSchema: WalletMigrationState,
): void {
  const result = applyMigration(migration, prevSchema)
  expect(result.batchedTransactions).toBeDefined()
  expect(result.batchedTransactions).toEqual({})
}

export function testBackfillBatchedTransactionAtomic(migration: WalletMigrationFn): void {
  const prev: WalletMigrationState = {
    batchedTransactions: {
      '0xa': { txHashes: ['0x1'], requestId: 'r1', chainId: 1 },
      '0xb': { txHashes: ['0x1', '0x2'], requestId: 'r2', chainId: 1 },
      '0xc': { txHashes: ['0x1'], requestId: 'r3', chainId: 1, atomic: false },
    },
  }
  const result = applyMigration(migration, prev)
  expect(result.batchedTransactions?.['0xa']?.atomic).toBe(true)
  expect(result.batchedTransactions?.['0xb']?.atomic).toBe(false)
  expect(result.batchedTransactions?.['0xc']?.atomic).toBe(false)
}
