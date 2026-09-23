'use strict'

/**
 * Shared Jest hook: cancel on-chain transaction watch forks and clear the module registry.
 * Import this file from app `setupFilesAfterEnv` when the suite can load `wallet` sagas
 * (mobile / extension / wallet). Keeps parity with production `cancel` + `finally` cleanup.
 */
const {
  resetOnChainTransactionWatchRegistryForTests,
} = require('wallet/src/features/transactions/onChainTransactionWatchRegistry')

afterEach(() => {
  resetOnChainTransactionWatchRegistryForTests()
})
