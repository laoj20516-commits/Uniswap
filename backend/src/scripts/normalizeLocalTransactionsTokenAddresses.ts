/**
 * One-pass migration: remap cross-chain stablecoin addresses on existing localTransactions.json rows.
 *
 * Usage (from backend/):
 *   yarn normalize:local-transactions-token-addresses
 */

import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { normalizeLocalTransactionDataSourceRow } from '../graphql/services/localTransactionTokenAddress.js'
import type { LocalTransactionDataSource } from '../types/dataSource.types.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { getLogger } from '../utils/logger.js'

const LOCAL_TRANSACTIONS_PATH = path.join(getBackendWebDir(), 'localTransactions.json')

function loadRows(): LocalTransactionDataSource[] {
  if (!fs.existsSync(LOCAL_TRANSACTIONS_PATH)) {
    throw new Error(`Missing ${LOCAL_TRANSACTIONS_PATH}`)
  }
  const parsed = JSON.parse(fs.readFileSync(LOCAL_TRANSACTIONS_PATH, 'utf-8'))
  if (Array.isArray(parsed)) {
    return parsed as LocalTransactionDataSource[]
  }
  if (parsed.data && Array.isArray(parsed.data)) {
    return parsed.data as LocalTransactionDataSource[]
  }
  throw new Error(`Unexpected format in ${LOCAL_TRANSACTIONS_PATH}`)
}

async function main(): Promise<void> {
  getLogger().info(`Loading ${LOCAL_TRANSACTIONS_PATH}`)
  const rows = loadRows()
  getLogger().info(`Normalizing ${rows.length} transaction rows`)
  const normalized = rows.map(normalizeLocalTransactionDataSourceRow)
  fs.writeFileSync(LOCAL_TRANSACTIONS_PATH, JSON.stringify(normalized, null, 2))
  getLogger().info(`Saved ${normalized.length} rows`)
}

const invokedDirectly =
  process.argv[1] != null && import.meta.url === pathToFileURL(process.argv[1]).href

if (invokedDirectly) {
  main().catch((error) => {
    getLogger().error('normalizeLocalTransactionsTokenAddresses failed', error)
    process.exit(1)
  })
}
