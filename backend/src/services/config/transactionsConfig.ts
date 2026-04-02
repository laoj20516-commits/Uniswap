/**
 * Transactions Service Configuration
 *
 * Configuration for transaction fetching: local-first with optional subgraph fallback.
 *
 * For chains like BNB where local transactions data may be empty, set
 * TRANSACTIONS_USE_SUBGRAPH=true to enable subgraph fallback.
 */

import { parseServiceEnvBool } from './parseServiceEnvBool.js'

/**
 * Transactions Configuration
 */
export interface TransactionsConfig {
  /** Use subgraph as fallback when local data returns empty (default false = local first) */
  useSubgraph: boolean
}

/**
 * Default transactions configuration
 */
export const DEFAULT_TRANSACTIONS_CONFIG: TransactionsConfig = {
  useSubgraph: true,
}

/**
 * Load transactions configuration from environment variables
 *
 * Set TRANSACTIONS_USE_SUBGRAPH=true to enable subgraph when local data is empty
 * (e.g. for BNB chain or chains without local transactions).
 */
export function loadTransactionsConfig(): TransactionsConfig {
  return {
    useSubgraph: parseServiceEnvBool('TRANSACTIONS_USE_SUBGRAPH', DEFAULT_TRANSACTIONS_CONFIG.useSubgraph),
  }
}
